# Fastline Garage — fastline-garage.pl

Strona warsztatu (mechanika + wulkanizacja, Zgierz) z rezerwacją online, panelem `/admin/` (grafik, zapytania, lekki CRM) i backendem w Supabase.

## Stack

- **Astro 7 + React 19 (wyspy) + TypeScript** — każda podstrona to statyczny HTML (SEO), interaktywne są tylko: okno rezerwacji, formularze i panel.
- **Motion** — animacje w rezerwacji i panelu; parallax / obrót koła — lekki skrypt `src/lib/motion-site.ts`.
- **Supabase** (projekt `Fastline Garage Backend`, ref `qnabcovillphvoxjfqfq`) — Postgres + funkcje RPC `SECURITY DEFINER`. Tabele mają RLS bez polityk: front woła wyłącznie `/rest/v1/rpc/public_*` (strona) i `admin_*` (panel, z tokenem sesji). Bez `supabase-js`.
- **Powiadomienia e-mail** — Resend przez `pg_net` prosto z bazy; klucz API i adres wpisuje się w panelu → Ustawienia.
- **GitHub Pages** — `.github/workflows/deploy.yml`, domena w `public/CNAME`.

## Uruchomienie

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # → dist/
npm run images     # regeneruje email-logo.png, og-image.jpg, ikony z public/brand/*.svg
```

## Wdrożenie (GitHub Pages)

1. Push do `main` → workflow buduje i publikuje `dist/`.
2. Repo → Settings → Pages → Source: **GitHub Actions**; Custom domain: `fastline-garage.pl`, Enforce HTTPS.
3. DNS domeny: rekordy `A` dla `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (+ opcjonalnie `AAAA`), `CNAME www` → `<user>.github.io`.

## Baza danych

Cały schemat: `supabase/migrations/0001_init.sql` (idempotentny — można uruchomić ponownie w SQL Editor).
Konto panelu zakłada się osobnym zapytaniem (hasło nie trafia do repo):

```sql
insert into app_users(login, name, role, pass_hash)
values ('Admin', 'Administrator', 'admin', extensions.crypt('<hasło>', extensions.gen_salt('bf', 10)));
```

### Logika grafiku

- Termin = 60 min, godziny `open_hour..close_hour` (domyślnie 8–16), dni z `work_days`, liczba stanowisk `stations`.
- Wyjątki dni (`day_overrides`) i blokady godzin (`blocks`) zmniejszają pojemność.
- Rezerwacja online i telefoniczna (panel) idą przez ten sam grafik: `pg_advisory_xact_lock` + unikalny indeks `(day, hour, station)` — dwie osoby nie zajmą tego samego stanowiska.

## Panel `/admin/`

Pulpit (KPI, dzisiejsze wizyty, wykres), Grafik (tydzień → dzień × stanowiska, dodawanie wizyt telefonicznych, blokady, zamykanie dni, liczba stanowisk na dzień), Zapytania (kanban: nowe → w kontakcie → umówione → zamknięte), Klienci (CRM: dane, pojazdy, historia), Ustawienia (grafik, usługi, wyjątki, Resend, użytkownicy). Nowe rezerwacje/zapytania: dźwięk + toast + licznik w menu (odpytywanie co 20 s).

## Do podmiany

- Zdjęcia w `src/assets/photos/` to tymczasowe kadry z Unsplash — docelowo prawdziwe zdjęcia warsztatu i maszyn (te same nazwy plików = zero zmian w kodzie).
- Godziny otwarcia w JSON-LD (`src/layouts/Base.astro`) i stopce: obecnie pn–pt 8:00–16:00 (godziny rezerwacji z briefu).
