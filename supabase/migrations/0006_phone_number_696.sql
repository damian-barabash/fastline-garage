-- Powrót do numeru warsztatu 696 696 948 w szablonach e-maili (zastępuje 0004)

CREATE OR REPLACE FUNCTION public._email_html(p_title text, p_lead text, p_rows jsonb, p_cta_label text, p_cta_url text, p_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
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
end $function$
;

CREATE OR REPLACE FUNCTION public._notify_client_booking(b bookings)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;
