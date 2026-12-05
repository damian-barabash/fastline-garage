-- 0005: pole-pułapka (honeypot) nie blokuje już formularzy.
-- Chrome na iOS autouzupełniał ukryte pole name="website" mimo autocomplete="off",
-- przez co public_inquiry/public_book zwracały 'spam' prawdziwym klientom (2026-12-05).
-- Ochronę przed spamem zapewniają limity (≤3 zgłoszenia / 10 min, ≤3 aktywne rezerwacje na telefon).

CREATE OR REPLACE FUNCTION public.public_book(p_day date, p_hour integer, p_name text, p_phone text, p_email text, p_services text[], p_car text DEFAULT NULL::text, p_wheel_size text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_hp text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s settings; v_cap int; v_station int; v_norm text := _norm_phone(p_phone); b bookings; v_active int; v_service text;
begin
  -- p_hp ignorowane (autouzupełnianie przeglądarek wypełniało pole-pułapkę)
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
  perform _notify_client_booking(b);
  return jsonb_build_object('ref', b.ref, 'day', b.day, 'hour', b.hour, 'service', b.service, 'name', b.name, 'email', b.email);
end $function$
;

CREATE OR REPLACE FUNCTION public.public_inquiry(p_kind text, p_name text, p_phone text DEFAULT NULL::text, p_email text DEFAULT NULL::text, p_make text DEFAULT NULL::text, p_model text DEFAULT NULL::text, p_year text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_preferred_date text DEFAULT NULL::text, p_extras text[] DEFAULT '{}'::text[], p_company text DEFAULT NULL::text, p_fleet_size text DEFAULT NULL::text, p_hp text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i inquiries; v_recent int;
begin
  -- p_hp ignorowane (autouzupełnianie przeglądarek wypełniało pole-pułapkę)
  if p_kind not in ('mechanika','flota') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  if _clean(p_name, 80) is null or length(btrim(p_name)) < 2 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if _clean(p_phone) is null and _clean(p_email) is null then raise exception 'invalid_contact' using errcode = '22023'; end if;
  if _clean(p_email) is not null and p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  if _clean(p_phone) is not null and length(coalesce(_norm_phone(p_phone), '')) < 9 then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if p_kind = 'mechanika' and _clean(p_description) is null then raise exception 'invalid_description' using errcode = '22023'; end if;

  select count(*) into v_recent from inquiries where created_at > now() - interval '10 minutes'
    and ((_norm_phone(phone) = _norm_phone(p_phone)) or (lower(email) = lower(btrim(p_email))));
  if v_recent >= 3 then raise exception 'too_many' using errcode = '22023'; end if;

  insert into inquiries(ref, kind, name, phone, email, make, model, year, description, preferred_date, extras, company, fleet_size, client_id)
  values (_ref(case when p_kind = 'flota' then 'F' else 'M' end), p_kind, _clean(p_name, 80), _clean(p_phone, 40), lower(_clean(p_email, 160)),
          _clean(p_make, 60), _clean(p_model, 60), _clean(p_year, 10), _clean(p_description, 3000), _clean(p_preferred_date, 120),
          coalesce((select array_agg(left(x, 60)) from unnest(p_extras) x where x in ('door-to-door','auto-zastepcze')), '{}'),
          _clean(p_company, 160), _clean(p_fleet_size, 40),
          _upsert_client(p_name, p_phone, p_email, p_company, p_kind = 'flota'))
  returning * into i;

  perform _log('inquiry', case when i.kind = 'flota' then 'Zapytanie flotowe: ' else 'Zapytanie — mechanika: ' end || i.name, 'inquiry', i.id);
  perform _notify_inquiry(i);
  return jsonb_build_object('ref', i.ref);
end $function$
;
