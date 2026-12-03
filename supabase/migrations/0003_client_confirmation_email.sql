-- 0003: firmowy szablon e-maili, potwierdzenie rezerwacji do klienta, reply-to.
-- Klucz Resend NIE jest w repo — ustawia się jednorazowo:
--   update settings set resend_key = '<re_…>', email_enabled = true where id = 1;

update settings set notify_email = 'biuro@fastline-garage.pl',
  email_from = 'Fastline Garage <rezerwacje@fastline-garage.pl>' where id = 1;

-- wysyłka z opcjonalnym Reply-To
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

-- firmowy szablon: czarne tło, czerwony pasek, logo, ostre rogi, bez wersalików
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

-- powiadomienie dla warsztatu (odpowiedź trafia od razu do klienta)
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

-- potwierdzenie dla klienta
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

-- rezerwacja online wysyła teraz dwa e-maile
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

revoke all on function _send_email(text, text, text, boolean, text) from public, anon, authenticated;
revoke all on function _email_html(text, text, jsonb, text, text, text) from public, anon, authenticated;
revoke all on function _notify_booking(bookings) from public, anon, authenticated;
revoke all on function _notify_client_booking(bookings) from public, anon, authenticated;
