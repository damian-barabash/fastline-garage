-- 0007: „Przegląd przed Świętami” — wizyty 30 min na tych samych stanowiskach co wulkanizacja.
-- Wulkanizacja zajmuje stanowisko na całą godzinę (minute 0, duration 60),
-- przegląd na pół godziny (minute 0 lub 30, duration 30). Konflikty są zawsze w obrębie
-- jednej pary (dzień, godzina), więc advisory lock 'slot:dzień:godzina' nadal wystarcza.

alter table bookings add column if not exists minute int not null default 0;
alter table bookings add column if not exists duration int not null default 60;
alter table bookings add column if not exists kind text not null default 'wulkanizacja';
do $$ begin
  alter table bookings add constraint bookings_minute_chk check (minute in (0, 30));
  alter table bookings add constraint bookings_duration_chk check (duration in (30, 60) and minute + duration <= 60);
  alter table bookings add constraint bookings_kind_chk check (kind in ('wulkanizacja', 'przeglad'));
exception when duplicate_object then null; end $$;

drop index if exists bookings_slot_uniq;
create unique index if not exists bookings_slot_uniq2 on bookings (day, hour, station, minute) where status <> 'cancelled';

alter table settings add column if not exists promo_enabled boolean not null default true;
alter table settings add column if not exists promo_until date not null default '2026-12-23';
alter table settings add column if not exists promo_price int not null default 79;

-- czy stanowisko jest wolne w danym przedziale (godzina + pół godziny lub cała godzina)
create or replace function _slot_free(p_day date, p_hour int, p_station int, p_minute int, p_dur int, p_exclude uuid default null)
returns boolean language sql stable set search_path = public as $$
  select not exists (
    select 1 from bookings
     where day = p_day and hour = p_hour and station = p_station and status <> 'cancelled'
       and id is distinct from p_exclude
       and (duration = 60 or p_dur = 60 or minute = p_minute))
$$;

create or replace function _free_stations(p_day date, p_hour int, p_minute int, p_dur int)
returns int language sql stable set search_path = public as $$
  select count(*)::int from generate_series(1, greatest(_capacity(p_day, p_hour), 0)) g
   where _slot_free(p_day, p_hour, g, p_minute, p_dur)
$$;

create or replace function _slot_label(b bookings) returns text language sql immutable as $$
  select lpad(b.hour::text, 2, '0') || ':' || lpad(b.minute::text, 2, '0') || '–'
      || lpad(((b.hour * 60 + b.minute + b.duration) / 60)::text, 2, '0') || ':'
      || lpad(((b.hour * 60 + b.minute + b.duration) % 60)::text, 2, '0')
$$;

create or replace function public_config() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'services', s.services, 'open_hour', s.open_hour, 'close_hour', s.close_hour,
    'horizon_days', s.horizon_days, 'min_notice_min', s.min_notice_min,
    'today', (_now_local())::date,
    'promo', jsonb_build_object('enabled', s.promo_enabled and s.promo_until >= _now_local()::date,
                                'until', s.promo_until, 'price', s.promo_price))
  from settings s where id = 1
$$;

drop function if exists public_availability(date, date);
create or replace function public_availability(p_from date, p_to date, p_kind text default 'wulkanizacja') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s settings; d date; h int; m int; cap int; free int; slots jsonb; out jsonb := '[]'; any_free boolean;
  v_now timestamp := _now_local(); v_last date; v_promo boolean := p_kind = 'przeglad';
begin
  select * into s from settings where id = 1;
  v_last := least(p_to, v_now::date + s.horizon_days, p_from + 62);
  if v_promo then
    v_last := case when s.promo_enabled then least(v_last, s.promo_until) else p_from - 1 end;
  end if;
  d := greatest(p_from, v_now::date);
  while d <= v_last loop
    slots := '[]'; any_free := false;
    for h in s.open_hour .. s.close_hour - 1 loop
      cap := _capacity(d, h);
      if cap > 0 then
        foreach m in array case when v_promo then array[0, 30] else array[0] end loop
          -- godziny, które już minęły (lub są za blisko), w ogóle nie są pokazywane
          if d + make_interval(hours => h, mins => m) >= v_now + make_interval(mins => s.min_notice_min) then
            free := _free_stations(d, h, m, case when v_promo then 30 else 60 end);
            slots := slots || jsonb_build_object('hour', h, 'minute', m, 'free', free);
            if free > 0 then any_free := true; end if;
          end if;
        end loop;
      end if;
    end loop;
    out := out || jsonb_build_object('day', d, 'open', jsonb_array_length(slots) > 0, 'available', any_free, 'slots', slots);
    d := d + 1;
  end loop;
  return out;
end $$;

drop function if exists public_book(date, int, text, text, text, text[], text, text, text, text);
create or replace function public_book(
  p_day date, p_hour int, p_name text, p_phone text, p_email text, p_services text[],
  p_car text default null, p_wheel_size text default null, p_notes text default null, p_hp text default null,
  p_kind text default 'wulkanizacja', p_minute int default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s settings; v_station int; v_norm text := _norm_phone(p_phone); b bookings; v_active int; v_service text;
  v_promo boolean := p_kind = 'przeglad'; v_minute int := coalesce(p_minute, 0); v_dur int;
begin
  -- p_hp ignorowane (autouzupełnianie przeglądarek wypełniało pole-pułapkę)
  select * into s from settings where id = 1;
  if p_kind not in ('wulkanizacja', 'przeglad') then raise exception 'invalid_service' using errcode = '22023'; end if;
  if _clean(p_name, 80) is null or length(btrim(p_name)) < 2 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_norm is null or length(v_norm) < 9 or length(v_norm) > 15 then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if _clean(p_email, 160) is null or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;

  if v_promo then
    v_service := 'Przegląd przed Świętami'; v_dur := 30;
    if v_minute not in (0, 30) or not s.promo_enabled or p_day > s.promo_until then
      raise exception 'slot_unavailable' using errcode = '22023';
    end if;
  else
    v_dur := 60; v_minute := 0;
    -- kilka usług naraz: tylko z listy w ustawieniach, w kolejności z ustawień
    select string_agg(x.v, ', ' order by x.o) into v_service
      from jsonb_array_elements_text(s.services) with ordinality x(v, o)
     where x.v = any(coalesce(p_services, '{}'));
    if v_service is null or cardinality(p_services) > 10 then raise exception 'invalid_service' using errcode = '22023'; end if;
  end if;

  if p_day is null or p_hour is null or p_day > _now_local()::date + s.horizon_days
     or p_day + make_interval(hours => p_hour, mins => v_minute) < _now_local() + make_interval(mins => s.min_notice_min) then
    raise exception 'slot_unavailable' using errcode = '22023';
  end if;

  select count(*) into v_active from bookings b2 join clients c on c.id = b2.client_id
   where c.phone_norm = v_norm and b2.status = 'confirmed' and b2.day >= _now_local()::date;
  if v_active >= 3 then raise exception 'too_many' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtext('slot:' || p_day || ':' || p_hour));
  select g into v_station from generate_series(1, greatest(_capacity(p_day, p_hour), 0)) g
   where _slot_free(p_day, p_hour, g, v_minute, v_dur)
   order by g limit 1;
  if v_station is null then raise exception 'slot_taken' using errcode = '22023'; end if;

  insert into bookings(ref, day, hour, minute, duration, kind, station, service, name, phone, email, car, wheel_size, notes, source, client_id)
  values (_ref(case when v_promo then 'P' else 'W' end), p_day, p_hour, v_minute, v_dur, p_kind, v_station, v_service,
          _clean(p_name, 80), _clean(p_phone, 40), lower(_clean(p_email, 160)),
          _clean(p_car, 120), case when v_promo then null else _clean(p_wheel_size, 40) end, _clean(p_notes, 1000), 'online',
          _upsert_client(p_name, p_phone, p_email))
  returning * into b;

  perform _log('booking', 'Rezerwacja online: ' || b.name || ' · ' || _fmt_day(b.day) || ' ' || _slot_label(b)
               || case when v_promo then ' (przegląd)' else '' end, 'booking', b.id);
  perform _notify_booking(b);
  perform _notify_client_booking(b);
  return jsonb_build_object('ref', b.ref, 'day', b.day, 'hour', b.hour, 'minute', b.minute, 'duration', b.duration,
                            'kind', b.kind, 'service', b.service, 'name', b.name, 'email', b.email);
exception when unique_violation then
  raise exception 'slot_taken' using errcode = '22023';
end $$;

create or replace function admin_booking_save(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); b bookings; old bookings; v_day date; v_hour int; v_station int; v_cap int; v_status text;
  v_kind text; v_minute int; v_dur int; v_service text;
begin
  v_day := (p->>'day')::date; v_hour := (p->>'hour')::int; v_station := nullif(p->>'station', '')::int;
  v_status := coalesce(p->>'status', 'confirmed');
  if p ? 'id' and nullif(p->>'id', '') is not null then
    select * into old from bookings where id = (p->>'id')::uuid for update;
    if not found then raise exception 'not_found' using errcode = '22023'; end if;
  end if;
  v_kind := coalesce(nullif(p->>'kind', ''), old.kind, 'wulkanizacja');
  if v_kind not in ('wulkanizacja', 'przeglad') then raise exception 'invalid_service' using errcode = '22023'; end if;
  v_dur := case when v_kind = 'przeglad' then 30 else 60 end;
  v_minute := case when v_kind = 'przeglad' then coalesce(nullif(p->>'minute', '')::int, 0) else 0 end;
  if v_minute not in (0, 30) then raise exception 'slot_unavailable' using errcode = '22023'; end if;
  v_service := coalesce(_clean(p->>'service', 400), case when v_kind = 'przeglad' then 'Przegląd przed Świętami' end);

  if v_status not in ('confirmed','done','cancelled','no_show') then raise exception 'invalid_status' using errcode = '22023'; end if;
  if _clean(p->>'name', 80) is null then raise exception 'invalid_name' using errcode = '22023'; end if;
  if _clean(p->>'phone', 40) is null then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if v_service is null then raise exception 'invalid_service' using errcode = '22023'; end if;
  if _clean(p->>'email', 160) is not null and p->>'email' !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;

  if v_status <> 'cancelled' and (old.id is null or old.day <> v_day or old.hour <> v_hour or old.minute <> v_minute
       or old.duration <> v_dur or old.station is distinct from v_station or old.status = 'cancelled') then
    perform pg_advisory_xact_lock(hashtext('slot:' || v_day || ':' || v_hour));
    v_cap := _capacity(v_day, v_hour);
    if coalesce((p->>'force')::boolean, false) then v_cap := greatest(v_cap, coalesce(v_station, 1)); end if;
    if v_station is not null and v_station > v_cap then raise exception 'station_unavailable' using errcode = '22023'; end if;
    if v_station is null or not _slot_free(v_day, v_hour, v_station, v_minute, v_dur, old.id) then
      if v_station is not null and not coalesce((p->>'auto_station')::boolean, true) then raise exception 'slot_taken' using errcode = '22023'; end if;
      select g into v_station from generate_series(1, greatest(v_cap, 0)) g
       where _slot_free(v_day, v_hour, g, v_minute, v_dur, old.id)
       order by g limit 1;
    end if;
    if v_station is null then raise exception 'slot_taken' using errcode = '22023'; end if;
  elsif old.id is not null then
    v_station := coalesce(v_station, old.station);
  end if;

  if old.id is null then
    insert into bookings(ref, day, hour, minute, duration, kind, station, service, name, phone, email, car, wheel_size, notes, internal_note, source, status, client_id, seen, created_by)
    values (_ref(case when v_kind = 'przeglad' then 'P' else 'W' end), v_day, v_hour, v_minute, v_dur, v_kind, v_station, v_service,
            _clean(p->>'name', 80), _clean(p->>'phone', 40), lower(_clean(p->>'email', 160)),
            _clean(p->>'car', 120), _clean(p->>'wheel_size', 40), _clean(p->>'notes', 1000), _clean(p->>'internal_note', 2000),
            coalesce(nullif(p->>'source', ''), 'phone'), v_status,
            coalesce(nullif(p->>'client_id', '')::uuid, _upsert_client(p->>'name', p->>'phone', p->>'email')), true, u.id)
    returning * into b;
    perform _log('booking', u.name || ' dodał(a) wizytę: ' || b.name || ' · ' || _fmt_day(b.day) || ' ' || _slot_label(b), 'booking', b.id, u.id);
  else
    update bookings set day = v_day, hour = v_hour, minute = v_minute, duration = v_dur, kind = v_kind, station = v_station, service = v_service,
      name = _clean(p->>'name', 80), phone = _clean(p->>'phone', 40), email = lower(_clean(p->>'email', 160)), car = _clean(p->>'car', 120),
      wheel_size = _clean(p->>'wheel_size', 40), notes = _clean(p->>'notes', 1000), internal_note = _clean(p->>'internal_note', 2000),
      status = v_status, seen = true, updated_at = now()
    where id = old.id returning * into b;
    perform _log('booking', u.name || ' zmienił(a) wizytę: ' || b.name ||
      case when old.status <> b.status then ' → ' || b.status
           when old.day <> b.day or old.hour <> b.hour or old.minute <> b.minute then ' → ' || _fmt_day(b.day) || ' ' || _slot_label(b)
           else '' end, 'booking', b.id, u.id);
  end if;
  return to_jsonb(b);
exception when unique_violation then
  raise exception 'slot_taken' using errcode = '22023';
end $$;

create or replace function admin_schedule(p_token text, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); s settings; v_days jsonb := '[]'; d date; o day_overrides; v_open boolean; v_st int;
begin
  select * into s from settings where id = 1;
  if p_to - p_from > 62 then p_to := p_from + 62; end if;
  d := p_from;
  while d <= p_to loop
    select * into o from day_overrides where day = d;
    if found then v_open := o.is_open; v_st := coalesce(o.stations, s.stations);
    else v_open := extract(isodow from d)::int = any (s.work_days); v_st := s.stations; o := null; end if;
    v_days := v_days || jsonb_build_object(
      'day', d, 'open', v_open, 'stations', v_st, 'override', case when o.day is not null then to_jsonb(o) end,
      'capacity', (select jsonb_object_agg(h::text, _capacity(d, h)) from generate_series(s.open_hour, s.close_hour - 1) h),
      'blocks', coalesce((select jsonb_agg(to_jsonb(bl) order by bl.hour nulls first) from blocks bl where bl.day = d), '[]'));
    d := d + 1;
  end loop;
  return jsonb_build_object(
    'settings', jsonb_build_object('open_hour', s.open_hour, 'close_hour', s.close_hour, 'stations', s.stations, 'services', s.services, 'work_days', s.work_days,
                                   'promo_until', s.promo_until, 'promo_price', s.promo_price),
    'days', v_days,
    'bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.day, b.hour, b.minute, b.station) from bookings b
                          where b.day between p_from and p_to and b.status <> 'cancelled'), '[]'),
    'today', _now_local()::date);
end $$;

create or replace function _notify_booking(b bookings) returns void language plpgsql security definer set search_path = public as $$
declare s settings; v_promo boolean := b.kind = 'przeglad';
begin
  select * into s from settings where id = 1;
  perform _send_email(s.notify_email,
    'Nowa rezerwacja' || case when v_promo then ' (przegląd)' else '' end || ': '
      || _fmt_day(b.day) || ' ' || lpad(b.hour::text, 2, '0') || ':' || lpad(b.minute::text, 2, '0') || ' — ' || b.name,
    _email_html(case when v_promo then 'Nowa rezerwacja: Przegląd przed Świętami' else 'Nowa rezerwacja wulkanizacji' end,
      'Klient zarezerwował termin przez stronę. Wizyta jest już w grafiku.',
      jsonb_build_array(
        jsonb_build_array('Termin', _fmt_day(b.day) || ', ' || _slot_label(b)),
        jsonb_build_array('Stanowisko', b.station::text),
        jsonb_build_array('Usługi', b.service),
        jsonb_build_array('Cena', case when v_promo then s.promo_price || ' zł' end),
        jsonb_build_array('Klient', b.name),
        jsonb_build_array('Telefon', b.phone),
        jsonb_build_array('E-mail', b.email),
        jsonb_build_array('Auto', b.car),
        jsonb_build_array('Rozmiar kół', b.wheel_size),
        jsonb_build_array('Uwagi', b.notes),
        jsonb_build_array('Numer', b.ref)),
      'Otwórz grafik', s.site_url || '/admin/#/grafik'),
    false, b.email);
exception when others then null;
end $$;

create or replace function _notify_client_booking(b bookings) returns void language plpgsql security definer set search_path = public as $$
declare s settings; v_promo boolean := b.kind = 'przeglad';
begin
  if coalesce(b.email, '') = '' then return; end if;
  select * into s from settings where id = 1;
  perform _send_email(b.email,
    'Potwierdzenie rezerwacji — ' || _fmt_day(b.day) || ', ' || lpad(b.hour::text, 2, '0') || ':' || lpad(b.minute::text, 2, '0'),
    _email_html('Rezerwacja potwierdzona',
      'Dzień dobry, ' || b.name || '! Termin jest zarezerwowany — czekamy na Ciebie w Fastline Garage.',
      jsonb_build_array(
        jsonb_build_array('Termin', _fmt_day(b.day) || ', ' || _slot_label(b)),
        jsonb_build_array('Usługi', b.service),
        jsonb_build_array('Cena', case when v_promo then s.promo_price || ' zł' end),
        jsonb_build_array('Auto', b.car),
        jsonb_build_array('Rozmiar kół', b.wheel_size),
        jsonb_build_array('Adres', 'ul. Marii Pawlikowskiej-Jasnorzewskiej 31' || E'\n' || '95-100 Zgierz'),
        jsonb_build_array('Numer rezerwacji', b.ref)),
      'Jak dojechać', 'https://maps.google.com/?cid=4684081333298468505',
      'Chcesz zmienić albo odwołać termin? Zadzwoń pod 696 696 948 lub po prostu odpowiedz na tę wiadomość.'),
    false, 'biuro@fastline-garage.pl');
exception when others then null;
end $$;

-- ───────────────────────── uprawnienia ─────────────────────────
revoke execute on all functions in schema public from public, anon, authenticated;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'public\_%' or p.proname like 'admin\_%')
  loop
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;
