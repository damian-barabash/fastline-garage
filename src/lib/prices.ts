// Cennik wulkanizacji — samochody osobowe, ceny brutto za 1 koło (komplet = 4 × cena).
// Źródło: arkusz „Propozycja cen” Fastline Garage z 25.11.2026.
export type Rim = 'stal' | 'alu';
export const SIZES: { rim: Rim; size: string }[] = [
  { rim: 'stal', size: 'do 14″' }, { rim: 'stal', size: '15–16″' }, { rim: 'stal', size: '17″' }, { rim: 'stal', size: '18″' },
  { rim: 'alu', size: 'do 14″' }, { rim: 'alu', size: '15–16″' }, { rim: 'alu', size: '17″' }, { rim: 'alu', size: '18″' },
  { rim: 'alu', size: '19″' }, { rim: 'alu', size: '20″' }, { rim: 'alu', size: '21″' }, { rim: 'alu', size: '22″' },
];
export const RIM_LABEL: Record<Rim, string> = { stal: 'Felgi stalowe', alu: 'Felgi aluminiowe' };

export const PRICE_SERVICES = [
  {
    id: 'na-aucie',
    title: 'Wymiana opon na aucie',
    sub: 'z wyważeniem',
    text: 'Zdejmujemy koła z auta, zmieniamy opony na tych samych felgach, wyważamy koła i zakładamy je na auto.',
    one: [30, 35, 40, 45, 35, 40, 45, 50, 55, 60, 65, 70],
  },
  {
    id: 'kola-wywazenie',
    title: 'Wymiana całych kół',
    sub: 'z wyważeniem',
    text: 'Zamieniamy koła na drugi komplet z już założonymi oponami i wyważamy je przed założeniem.',
    one: [25, 27.5, 30, 35, 27.5, 30, 35, 37.5, 40, 45, 47.5, 50],
  },
  {
    id: 'kola',
    title: 'Wymiana całych kół',
    sub: 'bez wyważenia',
    text: 'Zamieniamy koła na drugi komplet z już założonymi oponami, bez wyważania.',
    one: [20, 20, 20, 25, 20, 20, 20, 25, 25, 25, 30, 30],
  },
  {
    id: 'luzem',
    title: 'Wymiana opon na kołach luzem',
    sub: 'z wyważeniem',
    text: 'Przywozisz koła w bagażniku. Zdejmujemy stare opony z felg, zakładamy kolejne, wyważamy i oddajemy koła luzem. Za każde koło 10 zł mniej niż ta sama usługa na aucie.',
    one: [20, 25, 30, 35, 25, 30, 35, 40, 45, 50, 55, 60],
  },
];

export const zl = (n: number) => `${n.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;

// Cennik mechaniki — robocizna brutto, części/olej/płyny osobno.
// Źródło: arkusz „Fastline Garage Cennik”, zakładka „Mechanika” (Propozycja cen 25.11.2026).
// [usługa, jednostka, standard, premium, zakres]
export type MechRow = [string, string, number, number, string];
export const MECH_GROUPS: { id: string; title: string; rows: MechRow[] }[] = [
  { id: 'roboczogodzina', title: 'Roboczogodzina', rows: [
    ['Godzina pracy mechanika', '1 godz.', 260, 340, 'Dla prac rozliczanych według czasu.'],
  ] },
  { id: 'olej', title: 'Olej i filtry', rows: [
    ['Wymiana oleju i filtra oleju', '1 auto', 150, 220, 'Olej silnikowy, filtr oleju i kasowanie inspekcji olejowej, jeśli przewiduje ją model.'],
    ['Wymiana oleju i 3 filtrów', '1 pakiet', 230, 340, 'Filtry oleju, powietrza i kabinowy oraz kasowanie inspekcji, jeśli przewiduje ją model.'],
    ['Wymiana oleju i 4 filtrów', '1 pakiet', 320, 480, 'Jak w pakiecie z 3 filtrami, dodatkowo zewnętrzny filtr paliwa.'],
    ['Wymiana filtra powietrza', '1 szt.', 45, 70, 'Filtr powietrza silnika.'],
    ['Wymiana filtra kabinowego', '1 kpl.', 55, 90, 'Komplet filtrów kabinowych dla danego auta.'],
    ['Wymiana filtra paliwa', '1 szt.', 90, 140, 'Filtr zewnętrzny, umieszczony poza zbiornikiem.'],
  ] },
  { id: 'hamulce', title: 'Hamulce', rows: [
    ['Wymiana klocków przednich', '1 oś', 160, 240, 'Obie strony osi przedniej.'],
    ['Wymiana klocków tylnych', '1 oś', 160, 240, 'Obie strony osi tylnej, mechaniczny hamulec postojowy.'],
    ['Wymiana klocków tylnych z EPB', '1 oś', 200, 280, 'Obie strony osi tylnej, z trybem serwisowym hamulca elektrycznego.'],
    ['Wymiana tarcz i klocków z przodu', '1 oś', 250, 360, 'Obie tarcze i komplet klocków osi przedniej.'],
    ['Wymiana tarcz i klocków z tyłu', '1 oś', 280, 400, 'Obie tarcze i komplet klocków, mechaniczny hamulec postojowy.'],
    ['Wymiana tarcz i klocków z tyłu z EPB', '1 oś', 320, 440, 'Obie tarcze i komplet klocków, z trybem serwisowym hamulca elektrycznego.'],
    ['Wymiana płynu hamulcowego', '1 auto', 150, 210, 'Wymiana płynu i odpowietrzenie standardowego układu.'],
  ] },
  { id: 'serwis', title: 'Pozostałe usługi serwisowe', rows: [
    ['Wymiana płynu chłodniczego', '1 auto', 150, 220, 'Jeden obieg chłodzenia silnika wraz z odpowietrzeniem.'],
    ['Wymiana świec zapłonowych', '4 szt.', 140, 220, 'Silnik czterocylindrowy, świece dostępne od góry.'],
    ['Odczyt kodów usterek OBD', '1 auto', 100, 130, 'Odczyt i przekazanie kodów. Szukanie przyczyny usterki wyceniamy oddzielnie.'],
    ['Wymiana akumulatora 12 V', '1 szt.', 70, 100, 'Akumulator z typowym dostępem. Ewentualną rejestrację wyceniamy oddzielnie.'],
  ] },
  { id: 'zawieszenie', title: 'Zawieszenie i układ kierowniczy', rows: [
    ['Wymiana łącznika stabilizatora', '1 szt.', 110, 160, 'Jeden łącznik, jedna strona auta.'],
    ['Wymiana końcówki drążka', '1 szt.', 100, 150, 'Zewnętrzna końcówka drążka kierowniczego.'],
    ['Wymiana drążka kierowniczego', '1 szt.', 150, 220, 'Wewnętrzny drążek osiowy, jedna strona auta.'],
    ['Amortyzator lub sprężyna z przodu', '1 strona', 190, 280, 'Wymiana w kolumnie MacPhersona. Przy wymianie obu elementów jedna opłata za kolumnę.'],
    ['Wymiana amortyzatora z tyłu', '1 szt.', 140, 210, 'Amortyzator montowany oddzielnie od sprężyny.'],
    ['Wymiana sprężyny z tyłu', '1 szt.', 140, 210, 'Sprężyna stalowa montowana oddzielnie od amortyzatora.'],
  ] },
];
export const MECH_NOTES = [
  'Kategorię ustalamy przed zleceniem według modelu i wersji auta. Przykładowe modele premium to Audi A6, BMW serii 5 i Mercedes-Benz klasy E.',
  'Stałe ceny obejmują robociznę w opisanym zakresie. Roboczogodzinę stosujemy tylko do odrębnie uzgodnionych prac rozliczanych według czasu.',
  'Dodatkową pracę przy nietypowej konstrukcji lub utrudnionym demontażu uzgadniamy przed wykonaniem. Geometrię kół wyceniamy oddzielnie.',
];
