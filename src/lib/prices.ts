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
