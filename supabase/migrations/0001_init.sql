-- Fastline Garage — schema, booking engine, admin/CRM RPC
-- Wszystkie tabele: RLS włączony, brak polityk → dostęp wyłącznie przez funkcje SECURITY DEFINER.
-- Front woła tylko /rest/v1/rpc/public_* (strona) i /rest/v1/rpc/admin_* (panel, z tokenem sesji).

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net;

-- ───────────────────────── tables ─────────────────────────

create table if not exists app_users (
  id uuid primary key default gen_random_uuid(),
  login text not null unique,
  name text not null default '',
  pass_hash text not null,
  role text not null default 'staff' check (role in ('admin','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token text primary key,
  user_id uuid not null references app_users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  work_days int[] not null default '{1,2,3,4,5}',      -- ISO: 1=pn … 7=nd
  open_hour int not null default 8 check (open_hour between 0 and 23),
  close_hour int not null default 16 check (close_hour between 1 and 24),
  stations int not null default 2 check (stations between 1 and 20),
  horizon_days int not null default 60 check (horizon_days between 1 and 365),
  min_notice_min int not null default 60 check (min_notice_min between 0 and 10080),
  services jsonb not null default '["Wymiana opon","Wymiana kompletnych kół","Wyważanie kół","Naprawa opony","Przechowywanie opon","Utylizacja opon"]',
  email_enabled boolean not null default false,
  resend_key text,
  notify_email text default 'biuro@fastline-garage.pl',
  email_from text not null default 'Fastline Garage <rezerwacje@fastline-garage.pl>',
  site_url text not null default 'https://fastline-garage.pl',
  updated_at timestamptz not null default now()
);
insert into settings (id) values (1) on conflict do nothing;

create table if not exists day_overrides (
  day date primary key,
  is_open boolean not null,
  stations int check (stations between 0 and 20),
  note text
);

create table if not exists blocks (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  hour int check (hour between 0 and 23),          -- null = cały dzień
  stations int check (stations between 1 and 20),  -- null = wszystkie stanowiska
  reason text,
  created_by uuid references app_users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists blocks_day on blocks(day);

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  phone text,
  phone_norm text unique,
  email text,
  company text,
  is_fleet boolean not null default false,
  notes text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clients_email on clients (lower(email));

create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  make text, model text, year int, plate text, wheel_size text, notes text,
  created_at timestamptz not null default now()
);

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  day date not null,
  hour int not null check (hour between 0 and 23),
  station int not null check (station between 1 and 20),
  service text not null,
  name text not null,
  phone text not null,
  email text,
  car text, wheel_size text, notes text, internal_note text,
  source text not null default 'online' check (source in ('online','phone','admin')),
  status text not null default 'confirmed' check (status in ('confirmed','done','cancelled','no_show')),
  client_id uuid references clients(id) on delete set null,
  seen boolean not null default false,
  created_by uuid references app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table bookings add column if not exists email text;
-- jeden grafik: to samo stanowisko o tej samej godzinie nie może być zajęte dwa razy
create unique index if not exists bookings_slot_uniq on bookings(day, hour, station) where status <> 'cancelled';
create index if not exists bookings_day on bookings(day);
create index if not exists bookings_client on bookings(client_id);

create table if not exists inquiries (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  kind text not null check (kind in ('mechanika','flota')),
  name text not null,
  phone text, email text,
  make text, model text, year text,
  description text,
  preferred_date text,
  extras text[] not null default '{}',
  company text, fleet_size text,
  status text not null default 'new' check (status in ('new','contacted','scheduled','closed')),
  scheduled_at timestamptz,
  internal_note text,
  client_id uuid references clients(id) on delete set null,
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inquiries_client on inquiries(client_id);

create table if not exists activity (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null,
  message text not null,
  entity text, entity_id uuid,
  user_id uuid references app_users(id) on delete set null
);

create table if not exists email_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  to_email text, subject text,
  request_id bigint,
  error text
);

alter table app_users enable row level security;
alter table sessions enable row level security;
alter table settings enable row level security;
alter table day_overrides enable row level security;
alter table blocks enable row level security;
alter table clients enable row level security;
alter table vehicles enable row level security;
alter table bookings enable row level security;
alter table inquiries enable row level security;
alter table activity enable row level security;
alter table email_log enable row level security;

-- ───────────────────────── helpers (nie wystawione) ─────────────────────────

create or replace function _now_local() returns timestamp language sql stable
as $$ select (now() at time zone 'Europe/Warsaw') $$;

create or replace function _norm_phone(p text) returns text language sql immutable as $$
  select case
    when p is null then null
    when length(regexp_replace(p, '\D', '', 'g')) = 11 and regexp_replace(p, '\D', '', 'g') like '48%'
      then substr(regexp_replace(p, '\D', '', 'g'), 3)
    when length(regexp_replace(p, '\D', '', 'g')) = 0 then null
    else regexp_replace(p, '\D', '', 'g') end
$$;

create or replace function _ref(prefix text) returns text language sql volatile as $$
  select prefix || '-' || upper(substr(translate(encode(extensions.gen_random_bytes(6), 'base64'), '+/=0O1IL', 'XYZABCDE'), 1, 5))
$$;

create or replace function _clean(p text, maxlen int default 500) returns text language sql immutable as $$
  select nullif(left(btrim(coalesce(p, '')), maxlen), '')
$$;

create or replace function _esc(p text) returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

create or replace function _log(p_kind text, p_msg text, p_entity text default null, p_id uuid default null, p_user uuid default null)
returns void language sql as $$
  insert into activity(kind, message, entity, entity_id, user_id) values (p_kind, p_msg, p_entity, p_id, p_user)
$$;

-- ile stanowisk działa w danym dniu/godzinie (0 = zamknięte)
create or replace function _capacity(p_day date, p_hour int) returns int
language plpgsql stable set search_path = public as $$
declare s settings; o day_overrides; base int; blocked int; full_block boolean;
begin
  select * into s from settings where id = 1;
  if p_hour < s.open_hour or p_hour >= s.close_hour then return 0; end if;
  select * into o from day_overrides where day = p_day;
  if found then
    if not o.is_open then return 0; end if;
    base := coalesce(o.stations, s.stations);
  else
    if not (extract(isodow from p_day)::int = any (s.work_days)) then return 0; end if;
    base := s.stations;
  end if;
  select bool_or(stations is null), coalesce(sum(stations), 0)
    into full_block, blocked
    from blocks where day = p_day and (hour is null or hour = p_hour);
  if coalesce(full_block, false) then return 0; end if;
  return greatest(base - blocked, 0);
end $$;

create or replace function _upsert_client(p_name text, p_phone text, p_email text, p_company text default null, p_fleet boolean default false)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; v_norm text := _norm_phone(p_phone);
begin
  if v_norm is not null then
    select id into v_id from clients where phone_norm = v_norm;
  end if;
  if v_id is null and _clean(p_email) is not null then
    select id into v_id from clients where lower(email) = lower(btrim(p_email)) limit 1;
  end if;
  if v_id is null then
    insert into clients(name, phone, phone_norm, email, company, is_fleet)
    values (coalesce(_clean(p_name, 120), ''), _clean(p_phone, 40), v_norm, _clean(p_email, 160), _clean(p_company, 160), coalesce(p_fleet, false))
    returning id into v_id;
  else
    update clients set
      name = case when name = '' then coalesce(_clean(p_name, 120), '') else name end,
      phone = coalesce(phone, _clean(p_phone, 40)),
      phone_norm = coalesce(phone_norm, v_norm),
      email = coalesce(email, _clean(p_email, 160)),
      company = coalesce(company, _clean(p_company, 160)),
      is_fleet = is_fleet or coalesce(p_fleet, false),
      updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end $$;

-- ───────────────────────── e-mail (Resend przez pg_net) ─────────────────────────

drop function if exists _email_html(text, text, jsonb, text, text);
create or replace function _email_html(p_title text, p_lead text, p_rows jsonb, p_cta_label text, p_cta_url text, p_note text default null)
returns text language plpgsql stable set search_path = public as $$
declare r jsonb; rows_html text := ''; site text;
begin
  select site_url into site from settings where id = 1;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if coalesce(r->>1, '') <> '' then
      rows_html := rows_html ||
        '<tr><td style="padding:14px 0;border-bottom:1px solid #26262a;color:#8e8e93;font-size:14px;width:36%;vertical-align:top">'
        || _esc(r->>0) || '</td><td style="padding:14px 0;border-bottom:1px solid #26262a;color:#f5f5f4;font-size:15px;font-weight:600;line-height:1.45;vertical-align:top">'
        || replace(_esc(r->>1), E'\n', '<br>') || '</td></tr>';
    end if;
  end loop;
  return '<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    || '<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>' || _esc(p_title) || '</title></head>'
    || '<body style="margin:0;padding:0;background:#000000;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased">'
    || '<div style="display:none;max-height:0;overflow:hidden">' || _esc(p_lead) || '</div>'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000000;padding:36px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#141415;border:1px solid #232326">'
    || '<tr><td style="height:4px;background:#ed1b28;font-size:0;line-height:0">&nbsp;</td></tr>'
    || '<tr><td style="padding:32px 36px 0"><a href="' || site || '" style="text-decoration:none"><img src="' || site || '/email-logo.png" width="190" height="48" alt="Fastline Garage" style="display:block;border:0;width:190px;height:auto"></a></td></tr>'
    || '<tr><td style="padding:34px 36px 0">'
    || '<h1 style="margin:0 0 12px;color:#ffffff;font-size:28px;line-height:1.15;font-weight:700;letter-spacing:-0.5px">' || _esc(p_title) || '</h1>'
    || '<p style="margin:0;color:#a1a1a6;font-size:16px;line-height:1.55">' || _esc(p_lead) || '</p></td></tr>'
    || '<tr><td style="padding:22px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #26262a">' || rows_html || '</table></td></tr>'
    || case when p_cta_url is not null then
         '<tr><td style="padding:28px 36px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#ed1b28">'
         || '<a href="' || _esc(p_cta_url) || '" style="display:inline-block;padding:15px 28px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px">'
         || _esc(p_cta_label) || ' &rsaquo;</a></td></tr></table></td></tr>'
       else '' end
    || case when coalesce(p_note, '') <> '' then
         '<tr><td style="padding:22px 36px 0;color:#a1a1a6;font-size:14px;line-height:1.6">' || replace(_esc(p_note), E'\n', '<br>') || '</td></tr>'
       else '' end
    || '<tr><td style="padding:36px 36px 0"></td></tr>'
    || '<tr><td style="padding:22px 36px 26px;border-top:1px solid #232326;color:#6b6b70;font-size:13px;line-height:1.7">'
    || '<b style="color:#d4d4d8;font-weight:600">Fastline Garage</b> · mechanika i wulkanizacja<br>'
    || 'ul. Marii Pawlikowskiej-Jasnorzewskiej 31, 95-100 Zgierz<br>'
    || '<a href="tel:+48696696948" style="color:#d4d4d8;text-decoration:none">696 696 948</a> · '
    || '<a href="mailto:biuro@fastline-garage.pl" style="color:#d4d4d8;text-decoration:none">biuro@fastline-garage.pl</a> · '
    || '<a href="' || site || '" style="color:#d4d4d8;text-decoration:none">fastline-garage.pl</a></td></tr>'
    || '</table></td></tr></table></body></html>';
end $$;

drop function if exists _send_email(text, text, text, boolean);
create or replace function _send_email(p_to text, p_subject text, p_html text, p_force boolean default false, p_reply_to text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare s settings; v_req bigint; v_body jsonb;
begin
  select * into s from settings where id = 1;
  if (not s.email_enabled and not p_force) or coalesce(s.resend_key, '') = '' or coalesce(p_to, '') = '' then
    return null;
  end if;
  v_body := jsonb_build_object('from', s.email_from, 'to', string_to_array(replace(p_to, ' ', ''), ','), 'subject', p_subject, 'html', p_html);
  if coalesce(p_reply_to, '') <> '' then v_body := v_body || jsonb_build_object('reply_to', p_reply_to); end if;
  begin
    select net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || s.resend_key),
      body := v_body,
      timeout_milliseconds := 8000
    ) into v_req;
    insert into email_log(to_email, subject, request_id) values (p_to, p_subject, v_req);
  exception when others then
    insert into email_log(to_email, subject, error) values (p_to, p_subject, sqlerrm);
  end;
  return v_req;
end $$;

create or replace function _fmt_day(p_day date) returns text language sql immutable as $$
  select to_char(p_day, 'DD.MM.YYYY') || ' (' ||
    (array['pon.','wt.','śr.','czw.','pt.','sob.','niedz.'])[extract(isodow from p_day)::int] || ')'
$$;

create or replace function _notify_booking(b bookings) returns void language plpgsql security definer set search_path = public as $$
declare s settings;
begin
  select * into s from settings where id = 1;
  perform _send_email(s.notify_email,
    'Nowa rezerwacja: ' || _fmt_day(b.day) || ' ' || lpad(b.hour::text, 2, '0') || ':00 — ' || b.name,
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
      'Otwórz grafik', s.site_url || '/admin/#/grafik'),
    false, b.email);
exception when others then null;
end $$;

create or replace function _notify_client_booking(b bookings) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(b.email, '') = '' then return; end if;
  perform _send_email(b.email,
    'Potwierdzenie rezerwacji — ' || _fmt_day(b.day) || ', ' || lpad(b.hour::text, 2, '0') || ':00',
    _email_html('Rezerwacja potwierdzona',
      'Dzień dobry, ' || b.name || '! Termin jest zarezerwowany — czekamy na Ciebie w Fastline Garage.',
      jsonb_build_array(
        jsonb_build_array('Termin', _fmt_day(b.day) || ', ' || lpad(b.hour::text, 2, '0') || ':00–' || lpad((b.hour + 1)::text, 2, '0') || ':00'),
        jsonb_build_array('Usługi', b.service),
        jsonb_build_array('Auto', b.car),
        jsonb_build_array('Rozmiar kół', b.wheel_size),
        jsonb_build_array('Adres', 'ul. Marii Pawlikowskiej-Jasnorzewskiej 31' || E'\n' || '95-100 Zgierz'),
        jsonb_build_array('Numer rezerwacji', b.ref)),
      'Jak dojechać', 'https://maps.google.com/?cid=4684081333298468505',
      'Chcesz zmienić albo odwołać termin? Zadzwoń pod 696 696 948 lub po prostu odpowiedz na tę wiadomość.'),
    false, 'biuro@fastline-garage.pl');
exception when others then null;
end $$;

create or replace function _notify_inquiry(i inquiries) returns void language plpgsql security definer set search_path = public as $$
declare s settings; v_title text;
begin
  select * into s from settings where id = 1;
  v_title := case when i.kind = 'flota' then 'Zapytanie od floty' else 'Zapytanie o termin — mechanika' end;
  perform _send_email(s.notify_email,
    v_title || ': ' || i.name || coalesce(' · ' || nullif(concat_ws(' ', i.make, i.model), ''), ''),
    _email_html(v_title, 'Nowa wiadomość z formularza na stronie. Skontaktuj się z klientem, żeby ustalić termin.',
      jsonb_build_array(
        jsonb_build_array('Klient', i.name),
        jsonb_build_array('Firma', i.company),
        jsonb_build_array('Telefon', i.phone),
        jsonb_build_array('E-mail', i.email),
        jsonb_build_array('Auto', nullif(concat_ws(' ', i.make, i.model, nullif(i.year, '')), '')),
        jsonb_build_array('Wielkość floty', i.fleet_size),
        jsonb_build_array('Opis', i.description),
        jsonb_build_array('Preferowany termin', i.preferred_date),
        jsonb_build_array('Dodatkowo', nullif(array_to_string(i.extras, ', '), '')),
        jsonb_build_array('Numer', i.ref)),
      'Otwórz zapytania', s.site_url || '/admin/#/zapytania'));
exception when others then null;
end $$;

-- ───────────────────────── PUBLIC API (strona) ─────────────────────────

create or replace function public_config() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'services', s.services, 'open_hour', s.open_hour, 'close_hour', s.close_hour,
    'horizon_days', s.horizon_days, 'min_notice_min', s.min_notice_min,
    'today', (_now_local())::date)
  from settings s where id = 1
$$;

create or replace function public_availability(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s settings; d date; h int; cap int; taken int; slots jsonb; out jsonb := '[]'; any_free boolean;
  v_now timestamp := _now_local(); v_last date;
begin
  select * into s from settings where id = 1;
  v_last := least(p_to, v_now::date + s.horizon_days, p_from + 62);
  d := greatest(p_from, v_now::date);
  while d <= v_last loop
    slots := '[]'; any_free := false;
    for h in s.open_hour .. s.close_hour - 1 loop
      cap := _capacity(d, h);
      -- godziny, które już minęły (lub są za blisko), w ogóle nie są pokazywane
      if cap > 0 and d + make_interval(hours => h) >= v_now + make_interval(mins => s.min_notice_min) then
        select count(*) into taken from bookings where day = d and hour = h and status <> 'cancelled';
        slots := slots || jsonb_build_object('hour', h, 'free', greatest(cap - taken, 0));
        if cap - taken > 0 then any_free := true; end if;
      end if;
    end loop;
    out := out || jsonb_build_object('day', d, 'open', jsonb_array_length(slots) > 0, 'available', any_free, 'slots', slots);
    d := d + 1;
  end loop;
  return out;
end $$;

-- stara sygnatura (jedna usługa, bez e-maila)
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
  perform _notify_client_booking(b);
  return jsonb_build_object('ref', b.ref, 'day', b.day, 'hour', b.hour, 'service', b.service, 'name', b.name, 'email', b.email);
end $$;

create or replace function public_inquiry(
  p_kind text, p_name text, p_phone text default null, p_email text default null,
  p_make text default null, p_model text default null, p_year text default null,
  p_description text default null, p_preferred_date text default null, p_extras text[] default '{}',
  p_company text default null, p_fleet_size text default null, p_hp text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare i inquiries; v_recent int;
begin
  if coalesce(p_hp, '') <> '' then raise exception 'spam' using errcode = '22023'; end if;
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
end $$;

-- ───────────────────────── ADMIN: auth ─────────────────────────

create or replace function _auth(p_token text) returns app_users
language plpgsql security definer set search_path = public as $$
declare u app_users; s sessions;
begin
  select * into s from sessions where token = p_token and expires_at > now();
  if not found then raise exception 'unauthorized' using errcode = '28000'; end if;
  select * into u from app_users where id = s.user_id and active;
  if not found then raise exception 'unauthorized' using errcode = '28000'; end if;
  if s.expires_at < now() + interval '6 days' then
    update sessions set expires_at = now() + interval '7 days' where token = p_token;
  end if;
  return u;
end $$;

create or replace function admin_login(p_login text, p_password text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare u app_users; v_token text;
begin
  select * into u from app_users where lower(login) = lower(btrim(p_login)) and active;
  if not found or u.pass_hash <> extensions.crypt(p_password, u.pass_hash) then
    perform pg_sleep(0.6);
    raise exception 'invalid_credentials' using errcode = '28000';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into sessions(token, user_id, expires_at) values (v_token, u.id, now() + interval '7 days');
  delete from sessions where expires_at < now();
  return jsonb_build_object('token', v_token, 'user', jsonb_build_object('id', u.id, 'login', u.login, 'name', u.name, 'role', u.role));
end $$;

create or replace function admin_logout(p_token text) returns void
language sql security definer set search_path = public as $$ delete from sessions where token = p_token $$;

create or replace function admin_me(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  return jsonb_build_object('id', u.id, 'login', u.login, 'name', u.name, 'role', u.role);
end $$;

-- ───────────────────────── ADMIN: dashboard & poll ─────────────────────────

create or replace function admin_dashboard(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); v_today date := _now_local()::date;
begin
  return jsonb_build_object(
    'today', v_today,
    'now_hour', extract(hour from _now_local())::int,
    'kpi', jsonb_build_object(
      'today', (select count(*) from bookings where day = v_today and status <> 'cancelled'),
      'week', (select count(*) from bookings where day between v_today and v_today + 6 and status <> 'cancelled'),
      'new_inquiries', (select count(*) from inquiries where status = 'new'),
      'clients', (select count(*) from clients),
      'unseen_bookings', (select count(*) from bookings where not seen and source = 'online'),
      'unseen_inquiries', (select count(*) from inquiries where not seen),
      'capacity_today', (select coalesce(sum(_capacity(v_today, h)), 0) from settings s, generate_series(s.open_hour, s.close_hour - 1) h)),
    'today_bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.hour, b.station) from bookings b where b.day = v_today and b.status <> 'cancelled'), '[]'),
    'upcoming', coalesce((select jsonb_agg(x order by x->>'day', (x->>'hour')::int) from (
        select to_jsonb(b) x from bookings b where b.day > v_today and b.status = 'confirmed' order by b.day, b.hour limit 8) t), '[]'),
    'inquiries', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from (
        select * from inquiries where status in ('new','contacted') order by created_at desc limit 6) i), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.at desc) from (select * from activity order by at desc limit 12) a), '[]'),
    'chart', (select jsonb_agg(jsonb_build_object('day', d::date,
                'count', (select count(*) from bookings where day = d::date and status <> 'cancelled')) order by d)
              from generate_series(v_today - 6, v_today + 7, interval '1 day') d)
  );
end $$;

create or replace function admin_poll(p_token text, p_since timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  return jsonb_build_object(
    'now', now(),
    'bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at) from bookings b where b.created_at > p_since and b.source = 'online'), '[]'),
    'inquiries', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from inquiries i where i.created_at > p_since), '[]'),
    'unseen', jsonb_build_object(
      'bookings', (select count(*) from bookings where not seen and source = 'online'),
      'inquiries', (select count(*) from inquiries where not seen)));
end $$;

create or replace function admin_mark_seen(p_token text, p_entity text, p_id uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  if p_entity = 'booking' then
    update bookings set seen = true where (p_id is null or id = p_id) and not seen;
  elsif p_entity = 'inquiry' then
    update inquiries set seen = true where (p_id is null or id = p_id) and not seen;
  end if;
end $$;

-- ───────────────────────── ADMIN: grafik ─────────────────────────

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
    'settings', jsonb_build_object('open_hour', s.open_hour, 'close_hour', s.close_hour, 'stations', s.stations, 'services', s.services, 'work_days', s.work_days),
    'days', v_days,
    'bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.day, b.hour, b.station) from bookings b
                          where b.day between p_from and p_to and b.status <> 'cancelled'), '[]'),
    'today', _now_local()::date);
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

create or replace function admin_block_save(p_token text, p_day date, p_hour int, p_stations int, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); bl blocks;
begin
  insert into blocks(day, hour, stations, reason, created_by) values (p_day, p_hour, p_stations, _clean(p_reason, 200), u.id) returning * into bl;
  perform _log('block', u.name || ' zablokował(a) ' || _fmt_day(p_day) || coalesce(' ' || lpad(p_hour::text, 2, '0') || ':00', ' (cały dzień)'), 'block', bl.id, u.id);
  return to_jsonb(bl);
end $$;

create or replace function admin_block_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  delete from blocks where id = p_id;
  perform _log('block', u.name || ' odblokował(a) termin', 'block', p_id, u.id);
end $$;

create or replace function admin_day_override(p_token text, p_day date, p_is_open boolean, p_stations int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  if p_is_open is null then
    delete from day_overrides where day = p_day;
  else
    insert into day_overrides(day, is_open, stations, note) values (p_day, p_is_open, p_stations, _clean(p_note, 200))
    on conflict (day) do update set is_open = excluded.is_open, stations = excluded.stations, note = excluded.note;
  end if;
  perform _log('day', u.name || ' zmienił(a) dzień ' || _fmt_day(p_day) || ': ' ||
    case when p_is_open is null then 'domyślnie' when p_is_open then 'otwarty' || coalesce(' (' || p_stations || ' stan.)', '') else 'zamknięty' end, 'day', null, u.id);
end $$;

-- ───────────────────────── ADMIN: zapytania ─────────────────────────

create or replace function admin_inquiries(p_token text, p_kind text default null, p_status text default null, p_q text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  return coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from inquiries i
    where (p_kind is null or i.kind = p_kind) and (p_status is null or i.status = p_status)
      and (p_q is null or p_q = '' or concat_ws(' ', i.name, i.phone, i.email, i.make, i.model, i.company, i.description, i.ref) ilike '%' || p_q || '%')
    limit 500), '[]');
end $$;

create or replace function admin_inquiry_update(p_token text, p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); i inquiries; old inquiries;
begin
  select * into old from inquiries where id = p_id;
  if not found then raise exception 'not_found' using errcode = '22023'; end if;
  update inquiries set
    status = case when p ? 'status' then p->>'status' else status end,
    internal_note = case when p ? 'internal_note' then _clean(p->>'internal_note', 3000) else internal_note end,
    scheduled_at = case when p ? 'scheduled_at' then nullif(p->>'scheduled_at', '')::timestamptz else scheduled_at end,
    seen = true, updated_at = now()
  where id = p_id returning * into i;
  if old.status <> i.status then
    perform _log('inquiry', u.name || ': ' || i.name || ' → ' || i.status, 'inquiry', i.id, u.id);
  end if;
  return to_jsonb(i);
end $$;

create or replace function admin_inquiry_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  delete from inquiries where id = p_id;
end $$;

-- ───────────────────────── ADMIN: CRM ─────────────────────────

create or replace function admin_clients(p_token text, p_q text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  return coalesce((select jsonb_agg(x order by x->>'last_at' desc nulls last) from (
    select to_jsonb(c) || jsonb_build_object(
      'visits', (select count(*) from bookings b where b.client_id = c.id and b.status in ('confirmed','done')),
      'inquiries_count', (select count(*) from inquiries i where i.client_id = c.id),
      'vehicles', coalesce((select jsonb_agg(to_jsonb(v)) from vehicles v where v.client_id = c.id), '[]'),
      'last_at', greatest(c.created_at,
                          (select max(b.day + make_interval(hours => b.hour)) from bookings b where b.client_id = c.id)::timestamptz,
                          (select max(i.created_at) from inquiries i where i.client_id = c.id))) x
    from clients c
    where p_q is null or p_q = '' or concat_ws(' ', c.name, c.phone, c.email, c.company, c.notes, array_to_string(c.tags, ' ')) ilike '%' || p_q || '%'
       or exists (select 1 from vehicles v where v.client_id = c.id and concat_ws(' ', v.make, v.model, v.plate) ilike '%' || p_q || '%')
    limit 500) t), '[]');
end $$;

create or replace function admin_client(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  return (select to_jsonb(c) || jsonb_build_object(
    'vehicles', coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at) from vehicles v where v.client_id = c.id), '[]'),
    'bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.day desc, b.hour desc) from bookings b where b.client_id = c.id), '[]'),
    'inquiries', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from inquiries i where i.client_id = c.id), '[]'))
    from clients c where c.id = p_id);
end $$;

create or replace function admin_client_save(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); c clients; v_norm text := _norm_phone(p->>'phone');
begin
  if _clean(p->>'name', 120) is null then raise exception 'invalid_name' using errcode = '22023'; end if;
  if nullif(p->>'id', '') is null then
    insert into clients(name, phone, phone_norm, email, company, is_fleet, notes, tags)
    values (_clean(p->>'name', 120), _clean(p->>'phone', 40), v_norm, lower(_clean(p->>'email', 160)), _clean(p->>'company', 160),
            coalesce((p->>'is_fleet')::boolean, false), _clean(p->>'notes', 5000),
            coalesce((select array_agg(x) from jsonb_array_elements_text(p->'tags') x), '{}'))
    returning * into c;
    perform _log('client', u.name || ' dodał(a) klienta: ' || c.name, 'client', c.id, u.id);
  else
    update clients set name = _clean(p->>'name', 120), phone = _clean(p->>'phone', 40), phone_norm = v_norm,
      email = lower(_clean(p->>'email', 160)), company = _clean(p->>'company', 160),
      is_fleet = coalesce((p->>'is_fleet')::boolean, false), notes = _clean(p->>'notes', 5000),
      tags = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'tags') x), '{}'), updated_at = now()
    where id = (p->>'id')::uuid returning * into c;
  end if;
  return to_jsonb(c);
exception when unique_violation then
  raise exception 'phone_exists' using errcode = '22023';
end $$;

create or replace function admin_client_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  delete from clients where id = p_id;
end $$;

create or replace function admin_vehicle_save(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); v vehicles;
begin
  if nullif(p->>'id', '') is null then
    insert into vehicles(client_id, make, model, year, plate, wheel_size, notes)
    values ((p->>'client_id')::uuid, _clean(p->>'make', 60), _clean(p->>'model', 60), nullif(p->>'year', '')::int,
            upper(_clean(p->>'plate', 20)), _clean(p->>'wheel_size', 40), _clean(p->>'notes', 1000))
    returning * into v;
  else
    update vehicles set make = _clean(p->>'make', 60), model = _clean(p->>'model', 60), year = nullif(p->>'year', '')::int,
      plate = upper(_clean(p->>'plate', 20)), wheel_size = _clean(p->>'wheel_size', 40), notes = _clean(p->>'notes', 1000)
    where id = (p->>'id')::uuid returning * into v;
  end if;
  return to_jsonb(v);
end $$;

create or replace function admin_vehicle_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  delete from vehicles where id = p_id;
end $$;

-- ───────────────────────── ADMIN: ustawienia & użytkownicy ─────────────────────────

create or replace function admin_settings_get(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); s settings;
begin
  select * into s from settings where id = 1;
  return (to_jsonb(s) - 'resend_key') || jsonb_build_object(
    'has_resend_key', coalesce(s.resend_key, '') <> '',
    'resend_key_hint', case when coalesce(s.resend_key, '') <> '' then left(s.resend_key, 3) || '…' || right(s.resend_key, 4) end,
    'overrides', coalesce((select jsonb_agg(to_jsonb(o) order by o.day) from day_overrides o where o.day >= _now_local()::date), '[]'),
    'email_log', coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
        select to_jsonb(e) || jsonb_build_object('status_code', r.status_code, 'response', left(r.content, 300), 'net_error', r.error_msg) x
        from email_log e left join net._http_response r on r.id = e.request_id
        order by e.id desc limit 10) t), '[]'));
end $$;

create or replace function admin_settings_save(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  update settings set
    work_days = case when p ? 'work_days' then (select coalesce(array_agg(x::int order by x::int), '{}') from jsonb_array_elements_text(p->'work_days') x) else work_days end,
    open_hour = coalesce((p->>'open_hour')::int, open_hour),
    close_hour = coalesce((p->>'close_hour')::int, close_hour),
    stations = coalesce((p->>'stations')::int, stations),
    horizon_days = coalesce((p->>'horizon_days')::int, horizon_days),
    min_notice_min = coalesce((p->>'min_notice_min')::int, min_notice_min),
    services = case when p ? 'services' and jsonb_typeof(p->'services') = 'array' and jsonb_array_length(p->'services') > 0 then p->'services' else services end,
    email_enabled = coalesce((p->>'email_enabled')::boolean, email_enabled),
    notify_email = case when p ? 'notify_email' then _clean(p->>'notify_email', 300) else notify_email end,
    email_from = coalesce(_clean(p->>'email_from', 200), email_from),
    resend_key = case when coalesce((p->>'clear_resend_key')::boolean, false) then null
                      when _clean(p->>'resend_key', 200) is not null then btrim(p->>'resend_key') else resend_key end,
    updated_at = now()
  where id = 1;
  if (select open_hour >= close_hour from settings where id = 1) then raise exception 'invalid_hours' using errcode = '22023'; end if;
  perform _log('settings', u.name || ' zapisał(a) ustawienia', null, null, u.id);
  return admin_settings_get(p_token);
end $$;

create or replace function admin_test_email(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token); s settings; v_req bigint;
begin
  select * into s from settings where id = 1;
  if coalesce(s.resend_key, '') = '' then raise exception 'no_resend_key' using errcode = '22023'; end if;
  if coalesce(s.notify_email, '') = '' then raise exception 'no_notify_email' using errcode = '22023'; end if;
  v_req := _send_email(s.notify_email, 'Test powiadomień — Fastline Garage',
    _email_html('Powiadomienia działają', 'Tak będą wyglądać wiadomości o nowych rezerwacjach i zapytaniach.',
      jsonb_build_array(jsonb_build_array('Termin', _fmt_day(_now_local()::date) || ', 10:00–11:00'),
                        jsonb_build_array('Usługa', 'Wymiana opon'), jsonb_build_array('Klient', 'Jan Kowalski'),
                        jsonb_build_array('Telefon', '600 000 000')),
      'Otwórz panel', s.site_url || '/admin/'), true);
  return jsonb_build_object('request_id', v_req);
end $$;

create or replace function admin_users(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'login', a.login, 'name', a.name, 'role', a.role, 'active', a.active, 'created_at', a.created_at) order by a.created_at) from app_users a), '[]');
end $$;

create or replace function admin_user_save(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users := _auth(p_token); r app_users;
begin
  if u.role <> 'admin' and coalesce(nullif(p->>'id', '')::uuid, '00000000-0000-0000-0000-000000000000') <> u.id then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if nullif(p->>'id', '') is null then
    if length(coalesce(p->>'password', '')) < 8 then raise exception 'weak_password' using errcode = '22023'; end if;
    insert into app_users(login, name, role, pass_hash)
    values (btrim(p->>'login'), coalesce(_clean(p->>'name', 80), btrim(p->>'login')), coalesce(nullif(p->>'role', ''), 'staff'),
            extensions.crypt(p->>'password', extensions.gen_salt('bf', 10)))
    returning * into r;
  else
    if coalesce(p->>'password', '') <> '' and length(p->>'password') < 8 then raise exception 'weak_password' using errcode = '22023'; end if;
    update app_users set
      name = coalesce(_clean(p->>'name', 80), name),
      role = case when u.role = 'admin' and id <> u.id then coalesce(nullif(p->>'role', ''), role) else role end,
      active = case when u.role = 'admin' and id <> u.id then coalesce((p->>'active')::boolean, active) else active end,
      pass_hash = case when coalesce(p->>'password', '') <> '' then extensions.crypt(p->>'password', extensions.gen_salt('bf', 10)) else pass_hash end
    where id = (p->>'id')::uuid returning * into r;
    if coalesce(p->>'password', '') <> '' then
      delete from sessions where user_id = r.id and token <> p_token;
    end if;
  end if;
  return jsonb_build_object('id', r.id, 'login', r.login, 'name', r.name, 'role', r.role, 'active', r.active);
exception when unique_violation then
  raise exception 'login_exists' using errcode = '22023';
end $$;

create or replace function admin_user_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u app_users := _auth(p_token);
begin
  if u.role <> 'admin' or p_id = u.id then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from app_users where id = p_id;
end $$;

-- ───────────────────────── uprawnienia ─────────────────────────

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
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
