-- 0002: e-mail klienta przy rezerwacji + kilka usług w jednej wizycie
-- Uruchom w Supabase → SQL Editor (idempotentne).

alter table bookings add column if not exists email text;

create or replace function _notify_booking(b bookings) returns void language plpgsql security definer set search_path = public as $$
declare s settings;
begin
  select * into s from settings where id = 1;
  perform _send_email(s.notify_email,
    'Nowa rezerwacja: ' || _fmt_day(b.day) || ' ' || lpad(b.hour::text, 2, '0') || ':00 — ' || b.service,
    _email_html('Nowa rezerwacja wulkanizacji',
      'Klient zarezerwował termin przez stronę. Wizyta jest już w grafiku.',
      jsonb_build_array(
        jsonb_build_array('Termin', _fmt_day(b.day) || ', ' || lpad(b.hour::text, 2, '0') || ':00–' || lpad((b.hour + 1)::text, 2, '0') || ':00'),
        jsonb_build_array('Stanowisko', b.station::text),
        jsonb_build_array('Usługi', b.service),
        jsonb_build_array('Klient', b.name),
        jsonb_build_array('Telefon', b.phone),
        jsonb_build_array('E-mail', b.email),
        jsonb_build_array('Auto', b.car),
        jsonb_build_array('Rozmiar kół', b.wheel_size),
        jsonb_build_array('Uwagi', b.notes),
        jsonb_build_array('Numer', b.ref)),
      'Otwórz grafik', s.site_url || '/admin/#/grafik'));
exception when others then null;
end $$;

drop function if exists public_book(date, int, text, text, text, text, text, text, text);

create or replace function public_book(
  p_day date, p_hour int, p_name text, p_phone text, p_email text, p_services text[],
  p_car text default null, p_wheel_size text default null, p_notes text default null, p_hp text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s settings; v_cap int; v_station int; v_norm text := _norm_phone(p_phone); b bookings; v_active int; v_service text;
begin
  if coalesce(p_hp, '') <> '' then raise exception 'spam' using errcode = '22023'; end if;
  select * into s from settings where id = 1;
  if _clean(p_name, 80) is null or length(btrim(p_name)) < 2 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_norm is null or length(v_norm) < 9 or length(v_norm) > 15 then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if _clean(p_email, 160) is null or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  -- kilka usług naraz: tylko z listy w ustawieniach, w kolejności z ustawień
  select string_agg(x.v, ', ' order by x.o) into v_service
    from jsonb_array_elements_text(s.services) with ordinality x(v, o)
   where x.v = any(coalesce(p_services, '{}'));
  if v_service is null or cardinality(p_services) > 10 then raise exception 'invalid_service' using errcode = '22023'; end if;
  if p_day is null or p_hour is null or p_day > _now_local()::date + s.horizon_days
     or p_day + make_interval(hours => p_hour) < _now_local() + make_interval(mins => s.min_notice_min) then
    raise exception 'slot_unavailable' using errcode = '22023';
  end if;

  select count(*) into v_active from bookings b2 join clients c on c.id = b2.client_id
   where c.phone_norm = v_norm and b2.status = 'confirmed' and b2.day >= _now_local()::date;
  if v_active >= 3 then raise exception 'too_many' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtext('slot:' || p_day || ':' || p_hour));
  v_cap := _capacity(p_day, p_hour);
  select g into v_station from generate_series(1, greatest(v_cap, 0)) g
   where not exists (select 1 from bookings where day = p_day and hour = p_hour and station = g and status <> 'cancelled')
   order by g limit 1;
  if v_station is null then raise exception 'slot_taken' using errcode = '22023'; end if;

  insert into bookings(ref, day, hour, station, service, name, phone, email, car, wheel_size, notes, source, client_id)
  values (_ref('W'), p_day, p_hour, v_station, v_service, _clean(p_name, 80), _clean(p_phone, 40), lower(_clean(p_email, 160)),
          _clean(p_car, 120), _clean(p_wheel_size, 40), _clean(p_notes, 1000), 'online',
          _upsert_client(p_name, p_phone, p_email))
  returning * into b;

  perform _log('booking', 'Rezerwacja online: ' || b.name || ' · ' || _fmt_day(b.day) || ' ' || lpad(b.hour::text, 2, '0') || ':00', 'booking', b.id);
  perform _notify_booking(b);
  return jsonb_build_object('ref', b.ref, 'day', b.day, 'hour', b.hour, 'service', b.service, 'name', b.name, 'email', b.email);
end $$;

create or replace function admin_booking_save(p_token text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare u app_users := _auth(p_token); b bookings; old bookings; v_day date; v_hour int; v_station int; v_cap int; v_status text;
begin
  v_day := (p->>'day')::date; v_hour := (p->>'hour')::int; v_station := nullif(p->>'station', '')::int;
  v_status := coalesce(p->>'status', 'confirmed');
  if v_status not in ('confirmed','done','cancelled','no_show') then raise exception 'invalid_status' using errcode = '22023'; end if;
  if _clean(p->>'name', 80) is null then raise exception 'invalid_name' using errcode = '22023'; end if;
  if _clean(p->>'phone', 40) is null then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if _clean(p->>'service', 400) is null then raise exception 'invalid_service' using errcode = '22023'; end if;
  if _clean(p->>'email', 160) is not null and p->>'email' !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;

  if p ? 'id' and nullif(p->>'id', '') is not null then
    select * into old from bookings where id = (p->>'id')::uuid for update;
    if not found then raise exception 'not_found' using errcode = '22023'; end if;
  end if;

  if v_status <> 'cancelled' and (old.id is null or old.day <> v_day or old.hour <> v_hour or old.station is distinct from v_station or old.status = 'cancelled') then
    perform pg_advisory_xact_lock(hashtext('slot:' || v_day || ':' || v_hour));
    v_cap := _capacity(v_day, v_hour);
    if coalesce((p->>'force')::boolean, false) then v_cap := greatest(v_cap, coalesce(v_station, 1)); end if;
    if v_station is not null and v_station > v_cap then raise exception 'station_unavailable' using errcode = '22023'; end if;
    if v_station is null or exists (select 1 from bookings where day = v_day and hour = v_hour and station = v_station and status <> 'cancelled' and id is distinct from old.id) then
      if v_station is not null and not coalesce((p->>'auto_station')::boolean, true) then raise exception 'slot_taken' using errcode = '22023'; end if;
      select g into v_station from generate_series(1, greatest(v_cap, 0)) g
       where not exists (select 1 from bookings where day = v_day and hour = v_hour and station = g and status <> 'cancelled' and id is distinct from old.id)
       order by g limit 1;
    end if;
    if v_station is null then raise exception 'slot_taken' using errcode = '22023'; end if;
  elsif old.id is not null then
    v_station := coalesce(v_station, old.station);
  end if;

  if old.id is null then
    insert into bookings(ref, day, hour, station, service, name, phone, email, car, wheel_size, notes, internal_note, source, status, client_id, seen, created_by)
    values (_ref('W'), v_day, v_hour, v_station, p->>'service', _clean(p->>'name', 80), _clean(p->>'phone', 40), lower(_clean(p->>'email', 160)),
            _clean(p->>'car', 120), _clean(p->>'wheel_size', 40), _clean(p->>'notes', 1000), _clean(p->>'internal_note', 2000),
            coalesce(nullif(p->>'source', ''), 'phone'), v_status,
            coalesce(nullif(p->>'client_id', '')::uuid, _upsert_client(p->>'name', p->>'phone', p->>'email')), true, u.id)
    returning * into b;
    perform _log('booking', u.name || ' dodał(a) wizytę: ' || b.name || ' · ' || _fmt_day(b.day) || ' ' || lpad(b.hour::text, 2, '0') || ':00', 'booking', b.id, u.id);
  else
    update bookings set day = v_day, hour = v_hour, station = v_station, service = p->>'service',
      name = _clean(p->>'name', 80), phone = _clean(p->>'phone', 40), email = lower(_clean(p->>'email', 160)), car = _clean(p->>'car', 120),
      wheel_size = _clean(p->>'wheel_size', 40), notes = _clean(p->>'notes', 1000), internal_note = _clean(p->>'internal_note', 2000),
      status = v_status, seen = true, updated_at = now()
    where id = old.id returning * into b;
    perform _log('booking', u.name || ' zmienił(a) wizytę: ' || b.name ||
      case when old.status <> b.status then ' → ' || b.status
           when old.day <> b.day or old.hour <> b.hour then ' → ' || _fmt_day(b.day) || ' ' || lpad(b.hour::text, 2, '0') || ':00'
           else '' end, 'booking', b.id, u.id);
  end if;
  return to_jsonb(b);
exception when unique_violation then
  raise exception 'slot_taken' using errcode = '22023';
end $$;

revoke all on function public_book(date, int, text, text, text, text[], text, text, text, text) from public;

grant execute on function public_book(date, int, text, text, text, text[], text, text, text, text) to anon, authenticated;

revoke all on function _notify_booking(bookings) from public, anon, authenticated;
