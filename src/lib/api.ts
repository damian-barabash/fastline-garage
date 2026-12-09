import { SUPABASE_URL, SUPABASE_KEY } from './config';

export class ApiError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  invalid_name: 'Podaj imię (min. 2 znaki).',
  invalid_phone: 'Podaj poprawny numer telefonu.',
  invalid_email: 'Podaj poprawny adres e-mail.',
  invalid_contact: 'Podaj telefon lub e-mail, żebyśmy mogli odpowiedzieć.',
  invalid_description: 'Opisz krótko, czego potrzebuje auto.',
  invalid_service: 'Wybierz rodzaj usługi.',
  slot_unavailable: 'Ten termin jest już niedostępny. Wybierz inny.',
  slot_taken: 'Ktoś właśnie zarezerwował ten termin. Wybierz inną godzinę.',
  station_unavailable: 'To stanowisko jest niedostępne o tej godzinie.',
  too_many: 'Masz już kilka aktywnych rezerwacji. Zadzwoń do nas, jeśli potrzebujesz kolejnej.',
  invalid_credentials: 'Nieprawidłowy login lub hasło.',
  unauthorized: 'Sesja wygasła. Zaloguj się ponownie.',
  forbidden: 'Brak uprawnień.',
  weak_password: 'Hasło musi mieć co najmniej 8 znaków.',
  login_exists: 'Taki login już istnieje.',
  phone_exists: 'Klient z tym numerem telefonu już istnieje.',
  no_resend_key: 'Najpierw wpisz i zapisz klucz API Resend.',
  no_notify_email: 'Najpierw wpisz i zapisz adres do powiadomień.',
  invalid_hours: 'Godzina otwarcia musi być wcześniejsza niż zamknięcia.',
  invalid_status: 'Nieprawidłowy status.',
  not_found: 'Nie znaleziono rekordu.',
  network: 'Brak połączenia. Sprawdź internet i spróbuj ponownie.',
};

export const errorText = (e: unknown) => {
  const code = e instanceof ApiError ? e.code : 'network';
  return MESSAGES[code] ?? 'Coś poszło nie tak. Spróbuj ponownie lub zadzwoń: 696 696 948.';
};

export async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
      },
      body: JSON.stringify(args),
    });
  } catch {
    throw new ApiError('network');
  }
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(body?.message ?? `http_${res.status}`);
  return body as T;
}

export const pad = (n: number) => String(n).padStart(2, '0');
export const slotLabel = (h: number, m = 0, dur = 60) => {
  const end = h * 60 + m + dur;
  return `${pad(h)}:${pad(m)}–${pad(Math.floor(end / 60))}:${pad(end % 60)}`;
};

const DAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

export const parseDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const longDay = (iso: string) => {
  const d = parseDay(iso);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
};
export const shortDay = (iso: string) => {
  const d = parseDay(iso);
  return `${DAYS[d.getDay()].slice(0, 3)}. ${d.getDate()} ${MONTHS_GEN[d.getMonth()].slice(0, 3)}`;
};
