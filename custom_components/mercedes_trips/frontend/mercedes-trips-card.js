/**
 * Mercedes Logbook Card — Custom Lovelace card
 * Multi-trip Leaflet map, quick period filters, and stats for the selected
 * period compared with the one right before it. UI in English or Spanish,
 * following the Home Assistant user's language.
 */

// Leaflet and the display font ship with the integration (vendor/, next
// to this file) instead of coming from a CDN at runtime: nothing third
// party runs in the user's browser, and the card works offline. Leaflet's
// CSS is not loaded at all — the rules the card needs are inlined below.
const VENDOR_URL = new URL("vendor/", import.meta.url);
const LEAFLET_JS = new URL("leaflet.js?v=1.9.4", VENDOR_URL).href;
// Display face only (title + readout figures); everything else uses the
// HA theme's own font so the card sits naturally on the dashboard.
const BRAND_FONT_FACES = [600, 700].map(weight => `
  @font-face {
    font-family: "Chakra Petch"; font-style: normal; font-weight: ${weight}; font-display: swap;
    src: url("${new URL(`chakra-petch-${weight}.woff2`, VENDOR_URL).href}") format("woff2");
  }`).join("");

// Four colors, not ten — enough to tell recent trips apart on the map and
// in the list without turning either into a rainbow.
const ROUTE_COLORS = ["#00c2b2", "#ffb020", "#9a8cf0", "#ff6b5e"];

// Cap rendered waypoints per trip so long trips (hours of GPS points every
// 30s) don't stall the main thread when drawing/fitting the map.
const MAX_TRIP_POINTS = 300;

// mbapi2020 reports the car's position about every two minutes while it
// drives (measured on a real car: 4,700 fixes, 120 s apart, ~860 m apart in
// town). Each new fix glides the marker over this long instead of jumping.
const LIVE_GLIDE_MS = 1500;
// That two-minute rhythm, shown as a ring round the marker that fills up
// until the next fix is due.
const LIVE_FIX_INTERVAL_S = 120;
// A parked car is "at" a logged address when within this of a trip's end.
const LIVE_NEAR_KM = 0.25;

// UI strings. English is the fallback for every language without its own
// table; {name} placeholders are filled by _t().
const STRINGS = {
  en: {
    title: "Trip logbook",
    "filter.today": "Today",
    "filter.yesterday": "Yesterday",
    "filter.7d": "7 days",
    "filter.month": "This month",
    "filter.lastMonth": "Last month",
    "filter.year": "This year",
    "filter.custom": "Custom",
    "filter.group": "Period",
    from: "From",
    to: "To",
    hours: "Hours",
    apply: "Apply",
    backToDefault: "Back to 7 days",
    driving: "Driving",
    "live.drivingSince": "Driving since {time}",
    "live.parked": "Parked",
    "live.updated": "Updated {ago}",
    "live.parkedFor": "Parked for {time}",
    "live.updatedLower": "updated {ago}",
    "live.follow": "Follow the car",
    "live.following": "Following the car",
    "live.show": "Show the car",
    "live.position": "Where the car is",
    distance: "Distance",
    trips: "Trips",
    energy: "Energy",
    avgConsumption: "Avg. consumption",
    newValue: "New",
    vsPrevDay: "Compared with the previous day",
    vsPrevDays: "Compared with the previous {days} days",
    allHistory: "All history",
    hourRange: ", {from}:00 to {to}:00",
    today: "Today",
    yesterday: "Yesterday",
    unknownPlace: "Unknown location",
    emptyTitle: "No trips in this period",
    emptyBody: "Try a wider period.",
    "show.month": "Show this month",
    "show.year": "Show this year",
    departure: "From",
    arrival: "To",
    duration: "Duration",
    consumption: "Consumption",
    batteryUsed: "Battery used",
    odometer: "Odometer",
    cardDescription: "Trip map with quick period filters and period-over-period stats",
  },
  es: {
    title: "Cuaderno de ruta",
    "filter.today": "Hoy",
    "filter.yesterday": "Ayer",
    "filter.7d": "7 días",
    "filter.month": "Este mes",
    "filter.lastMonth": "Mes anterior",
    "filter.year": "Este año",
    "filter.custom": "Personalizado",
    "filter.group": "Periodo",
    from: "Desde",
    to: "Hasta",
    hours: "Horas",
    apply: "Aplicar",
    backToDefault: "Volver a 7 días",
    driving: "En ruta",
    "live.drivingSince": "En ruta desde {time}",
    "live.parked": "Aparcado",
    "live.updated": "Actualizado {ago}",
    "live.parkedFor": "Aparcado desde hace {time}",
    "live.updatedLower": "actualizado {ago}",
    "live.follow": "Seguir al coche",
    "live.following": "Siguiendo al coche",
    "live.show": "Ver el coche",
    "live.position": "Dónde está el coche",
    distance: "Distancia",
    trips: "Trayectos",
    energy: "Energía",
    avgConsumption: "Consumo medio",
    newValue: "Nuevo",
    vsPrevDay: "Comparado con el día anterior",
    vsPrevDays: "Comparado con los {days} días anteriores",
    allHistory: "Todo el historial",
    hourRange: ", de {from}:00 a {to}:00",
    today: "Hoy",
    yesterday: "Ayer",
    unknownPlace: "Ubicación desconocida",
    emptyTitle: "No hay trayectos en estas fechas",
    emptyBody: "Prueba con un periodo más amplio.",
    "show.month": "Ver este mes",
    "show.year": "Ver este año",
    departure: "Salida",
    arrival: "Llegada",
    duration: "Duración",
    consumption: "Consumo",
    batteryUsed: "Batería usada",
    odometer: "Odómetro",
    cardDescription: "Mapa de trayectos con filtros rápidos y estadísticas comparativas",
  },
  af: {
    title: "Ritlogboek",
    "filter.today": "Vandag",
    "filter.yesterday": "Gister",
    "filter.7d": "7 dae",
    "filter.month": "Hierdie maand",
    "filter.lastMonth": "Verlede maand",
    "filter.year": "Hierdie jaar",
    "filter.custom": "Pasgemaak",
    "filter.group": "Tydperk",
    from: "Van",
    to: "Tot",
    hours: "Ure",
    apply: "Pas toe",
    backToDefault: "Terug na 7 dae",
    driving: "Aan die ry",
    "live.drivingSince": "Ry sedert {time}",
    "live.parked": "Geparkeer",
    "live.updated": "Bygewerk {ago}",
    "live.parkedFor": "Al {time} geparkeer",
    "live.updatedLower": "bygewerk {ago}",
    "live.follow": "Volg die motor",
    "live.following": "Volg tans die motor",
    "live.show": "Wys die motor",
    "live.position": "Waar die motor is",
    distance: "Afstand",
    trips: "Ritte",
    energy: "Energie",
    avgConsumption: "Gem. verbruik",
    newValue: "Nuut",
    vsPrevDay: "Vergeleke met die vorige dag",
    vsPrevDays: "Vergeleke met die vorige {days} dae",
    allHistory: "Alle geskiedenis",
    hourRange: ", van {from}:00 tot {to}:00",
    today: "Vandag",
    yesterday: "Gister",
    unknownPlace: "Onbekende ligging",
    emptyTitle: "Geen ritte in hierdie tydperk nie",
    emptyBody: "Probeer 'n langer tydperk.",
    "show.month": "Wys hierdie maand",
    "show.year": "Wys hierdie jaar",
    departure: "Vertrek",
    arrival: "Aankoms",
    duration: "Duur",
    consumption: "Verbruik",
    batteryUsed: "Battery gebruik",
    odometer: "Odometer",
    cardDescription: "Ritkaart met vinnige tydperkfilters en vergelyking met die vorige tydperk",
  },
  ar: {
    title: "سجل الرحلات",
    "filter.today": "اليوم",
    "filter.yesterday": "أمس",
    "filter.7d": "7 أيام",
    "filter.month": "هذا الشهر",
    "filter.lastMonth": "الشهر الماضي",
    "filter.year": "هذا العام",
    "filter.custom": "مخصص",
    "filter.group": "الفترة",
    from: "من",
    to: "إلى",
    hours: "الساعات",
    apply: "تطبيق",
    backToDefault: "العودة إلى 7 أيام",
    driving: "في الطريق",
    "live.drivingSince": "في الطريق منذ {time}",
    "live.parked": "متوقفة",
    "live.updated": "آخر تحديث {ago}",
    "live.parkedFor": "متوقفة منذ {time}",
    "live.updatedLower": "آخر تحديث {ago}",
    "live.follow": "تتبّع السيارة",
    "live.following": "جارٍ تتبّع السيارة",
    "live.show": "عرض السيارة",
    "live.position": "موقع السيارة",
    distance: "المسافة",
    trips: "الرحلات",
    energy: "الطاقة",
    avgConsumption: "متوسط الاستهلاك",
    newValue: "جديد",
    vsPrevDay: "مقارنةً باليوم السابق",
    vsPrevDays: "مقارنةً بالأيام الـ{days} السابقة",
    allHistory: "كل السجل",
    hourRange: "، من {from}:00 إلى {to}:00",
    today: "اليوم",
    yesterday: "أمس",
    unknownPlace: "موقع غير معروف",
    emptyTitle: "لا توجد رحلات في هذه الفترة",
    emptyBody: "جرّب فترة أطول.",
    "show.month": "عرض هذا الشهر",
    "show.year": "عرض هذا العام",
    departure: "الانطلاق",
    arrival: "الوصول",
    duration: "المدة",
    consumption: "الاستهلاك",
    batteryUsed: "البطارية المستهلكة",
    odometer: "عداد المسافات",
    cardDescription: "خريطة الرحلات مع فلاتر سريعة للفترات وإحصاءات مقارنة بالفترة السابقة",
  },
  bg: {
    title: "Дневник на пътуванията",
    "filter.today": "Днес",
    "filter.yesterday": "Вчера",
    "filter.7d": "7 дни",
    "filter.month": "Този месец",
    "filter.lastMonth": "Миналия месец",
    "filter.year": "Тази година",
    "filter.custom": "Друг период",
    "filter.group": "Период",
    from: "От",
    to: "До",
    hours: "Часове",
    apply: "Приложи",
    backToDefault: "Обратно към 7 дни",
    driving: "В движение",
    "live.drivingSince": "В движение от {time}",
    "live.parked": "Паркиран",
    "live.updated": "Обновено {ago}",
    "live.parkedFor": "Паркиран от {time}",
    "live.updatedLower": "обновено {ago}",
    "live.follow": "Следвай колата",
    "live.following": "Следване на колата",
    "live.show": "Покажи колата",
    "live.position": "Къде е колата",
    distance: "Разстояние",
    trips: "Пътувания",
    energy: "Енергия",
    avgConsumption: "Ср. разход",
    newValue: "Ново",
    vsPrevDay: "Спрямо предходния ден",
    vsPrevDays: "Спрямо предходните {days} дни",
    allHistory: "Цялата история",
    hourRange: ", от {from}:00 до {to}:00",
    today: "Днес",
    yesterday: "Вчера",
    unknownPlace: "Неизвестно място",
    emptyTitle: "Няма пътувания за този период",
    emptyBody: "Опитайте с по-дълъг период.",
    "show.month": "Покажи този месец",
    "show.year": "Покажи тази година",
    departure: "Тръгване",
    arrival: "Пристигане",
    duration: "Продължителност",
    consumption: "Разход",
    batteryUsed: "Изразходвана батерия",
    odometer: "Одометър",
    cardDescription: "Карта на пътуванията с бързи филтри по период и сравнение с предходния период",
  },
  bn: {
    title: "যাত্রা লগবুক",
    "filter.today": "আজ",
    "filter.yesterday": "গতকাল",
    "filter.7d": "৭ দিন",
    "filter.month": "এই মাস",
    "filter.lastMonth": "গত মাস",
    "filter.year": "এই বছর",
    "filter.custom": "কাস্টম",
    "filter.group": "সময়কাল",
    from: "থেকে",
    to: "পর্যন্ত",
    hours: "ঘণ্টা",
    apply: "প্রয়োগ করুন",
    backToDefault: "৭ দিনে ফিরে যান",
    driving: "চলছে",
    "live.drivingSince": "{time} থেকে চলছে",
    "live.parked": "পার্ক করা",
    "live.updated": "{ago} আপডেট হয়েছে",
    "live.parkedFor": "{time} ধরে পার্ক করা",
    "live.updatedLower": "{ago} আপডেট হয়েছে",
    "live.follow": "গাড়িটি অনুসরণ করুন",
    "live.following": "গাড়িটি অনুসরণ করা হচ্ছে",
    "live.show": "গাড়িটি দেখান",
    "live.position": "গাড়িটি কোথায়",
    distance: "দূরত্ব",
    trips: "যাত্রা",
    energy: "শক্তি",
    avgConsumption: "গড় খরচ",
    newValue: "নতুন",
    vsPrevDay: "আগের দিনের তুলনায়",
    vsPrevDays: "আগের {days} দিনের তুলনায়",
    allHistory: "সম্পূর্ণ ইতিহাস",
    hourRange: ", {from}:00 থেকে {to}:00",
    today: "আজ",
    yesterday: "গতকাল",
    unknownPlace: "অজানা অবস্থান",
    emptyTitle: "এই সময়কালে কোনো যাত্রা নেই",
    emptyBody: "আরও বড় সময়কাল বেছে দেখুন।",
    "show.month": "এই মাস দেখান",
    "show.year": "এই বছর দেখান",
    departure: "যাত্রা শুরু",
    arrival: "গন্তব্য",
    duration: "স্থায়িত্ব",
    consumption: "খরচ",
    batteryUsed: "ব্যবহৃত ব্যাটারি",
    odometer: "ওডোমিটার",
    cardDescription: "যাত্রার মানচিত্র, দ্রুত সময়কাল ফিল্টার ও আগের সময়কালের সঙ্গে তুলনামূলক পরিসংখ্যান",
  },
  bs: {
    title: "Dnevnik vožnji",
    "filter.today": "Danas",
    "filter.yesterday": "Jučer",
    "filter.7d": "7 dana",
    "filter.month": "Ovaj mjesec",
    "filter.lastMonth": "Prošli mjesec",
    "filter.year": "Ova godina",
    "filter.custom": "Prilagođeno",
    "filter.group": "Period",
    from: "Od",
    to: "Do",
    hours: "Sati",
    apply: "Primijeni",
    backToDefault: "Nazad na 7 dana",
    driving: "U vožnji",
    "live.drivingSince": "U vožnji od {time}",
    "live.parked": "Parkiran",
    "live.updated": "Ažurirano {ago}",
    "live.parkedFor": "Parkiran već {time}",
    "live.updatedLower": "ažurirano {ago}",
    "live.follow": "Prati auto",
    "live.following": "Praćenje auta",
    "live.show": "Prikaži auto",
    "live.position": "Gdje je auto",
    distance: "Udaljenost",
    trips: "Vožnje",
    energy: "Energija",
    avgConsumption: "Prosj. potrošnja",
    newValue: "Novo",
    vsPrevDay: "U poređenju s prethodnim danom",
    vsPrevDays: "U poređenju s prethodnim periodom (broj dana: {days})",
    allHistory: "Cijela historija",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Danas",
    yesterday: "Jučer",
    unknownPlace: "Nepoznata lokacija",
    emptyTitle: "Nema vožnji u ovom periodu",
    emptyBody: "Pokušajte s dužim periodom.",
    "show.month": "Prikaži ovaj mjesec",
    "show.year": "Prikaži ovu godinu",
    departure: "Polazak",
    arrival: "Dolazak",
    duration: "Trajanje",
    consumption: "Potrošnja",
    batteryUsed: "Potrošena baterija",
    odometer: "Kilometraža",
    cardDescription: "Mapa vožnji s brzim filterima perioda i poređenjem s prethodnim periodom",
  },
  ca: {
    title: "Quadern de ruta",
    "filter.today": "Avui",
    "filter.yesterday": "Ahir",
    "filter.7d": "7 dies",
    "filter.month": "Aquest mes",
    "filter.lastMonth": "Mes passat",
    "filter.year": "Aquest any",
    "filter.custom": "Personalitzat",
    "filter.group": "Període",
    from: "Des de",
    to: "Fins a",
    hours: "Hores",
    apply: "Aplica",
    backToDefault: "Torna a 7 dies",
    driving: "En ruta",
    "live.drivingSince": "En ruta des de les {time}",
    "live.parked": "Aparcat",
    "live.updated": "Actualitzat {ago}",
    "live.parkedFor": "Aparcat des de fa {time}",
    "live.updatedLower": "actualitzat {ago}",
    "live.follow": "Segueix el cotxe",
    "live.following": "Seguint el cotxe",
    "live.show": "Mostra el cotxe",
    "live.position": "On és el cotxe",
    distance: "Distància",
    trips: "Trajectes",
    energy: "Energia",
    avgConsumption: "Consum mitjà",
    newValue: "Nou",
    vsPrevDay: "Comparat amb el dia anterior",
    vsPrevDays: "Comparat amb els {days} dies anteriors",
    allHistory: "Tot l'historial",
    hourRange: ", de {from}:00 a {to}:00",
    today: "Avui",
    yesterday: "Ahir",
    unknownPlace: "Ubicació desconeguda",
    emptyTitle: "No hi ha trajectes en aquest període",
    emptyBody: "Prova un període més ampli.",
    "show.month": "Mostra aquest mes",
    "show.year": "Mostra aquest any",
    departure: "Sortida",
    arrival: "Arribada",
    duration: "Durada",
    consumption: "Consum",
    batteryUsed: "Bateria usada",
    odometer: "Comptaquilòmetres",
    cardDescription: "Mapa de trajectes amb filtres ràpids de període i estadístiques comparades amb el període anterior",
  },
  cs: {
    title: "Kniha jízd",
    "filter.today": "Dnes",
    "filter.yesterday": "Včera",
    "filter.7d": "7 dní",
    "filter.month": "Tento měsíc",
    "filter.lastMonth": "Minulý měsíc",
    "filter.year": "Tento rok",
    "filter.custom": "Vlastní",
    "filter.group": "Období",
    from: "Od",
    to: "Do",
    hours: "Hodiny",
    apply: "Použít",
    backToDefault: "Zpět na 7 dní",
    driving: "Na cestě",
    "live.drivingSince": "Na cestě od {time}",
    "live.parked": "Zaparkováno",
    "live.updated": "Aktualizováno {ago}",
    "live.parkedFor": "Parkuje {time}",
    "live.updatedLower": "aktualizováno {ago}",
    "live.follow": "Sledovat auto",
    "live.following": "Sledování auta",
    "live.show": "Zobrazit auto",
    "live.position": "Kde je auto",
    distance: "Vzdálenost",
    trips: "Jízdy",
    energy: "Energie",
    avgConsumption: "Prům. spotřeba",
    newValue: "Nové",
    vsPrevDay: "Oproti předchozímu dni",
    vsPrevDays: "Oproti předchozímu období (počet dní: {days})",
    allHistory: "Celá historie",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Dnes",
    yesterday: "Včera",
    unknownPlace: "Neznámé místo",
    emptyTitle: "V tomto období žádné jízdy",
    emptyBody: "Zkuste delší období.",
    "show.month": "Zobrazit tento měsíc",
    "show.year": "Zobrazit tento rok",
    departure: "Odjezd",
    arrival: "Příjezd",
    duration: "Doba trvání",
    consumption: "Spotřeba",
    batteryUsed: "Spotřebovaná baterie",
    odometer: "Stav tachometru",
    cardDescription: "Mapa jízd s rychlými filtry období a srovnáním s předchozím obdobím",
  },
  cy: {
    title: "Llyfr log teithiau",
    "filter.today": "Heddiw",
    "filter.yesterday": "Ddoe",
    "filter.7d": "7 diwrnod",
    "filter.month": "Y mis hwn",
    "filter.lastMonth": "Mis diwethaf",
    "filter.year": "Eleni",
    "filter.custom": "Personol",
    "filter.group": "Cyfnod",
    from: "O",
    to: "I",
    hours: "Oriau",
    apply: "Gweithredu",
    backToDefault: "Nôl i 7 diwrnod",
    driving: "Yn gyrru",
    "live.drivingSince": "Yn gyrru ers {time}",
    "live.parked": "Wedi parcio",
    "live.updated": "Diweddarwyd {ago}",
    "live.parkedFor": "Wedi parcio ers {time}",
    "live.updatedLower": "diweddarwyd {ago}",
    "live.follow": "Dilyn y car",
    "live.following": "Yn dilyn y car",
    "live.show": "Dangos y car",
    "live.position": "Ble mae'r car",
    distance: "Pellter",
    trips: "Teithiau",
    energy: "Ynni",
    avgConsumption: "Defnydd cyfartalog",
    newValue: "Newydd",
    vsPrevDay: "O'i gymharu â'r diwrnod blaenorol",
    vsPrevDays: "O'i gymharu â'r {days} diwrnod blaenorol",
    allHistory: "Yr holl hanes",
    hourRange: ", {from}:00 i {to}:00",
    today: "Heddiw",
    yesterday: "Ddoe",
    unknownPlace: "Lleoliad anhysbys",
    emptyTitle: "Dim teithiau yn y cyfnod hwn",
    emptyBody: "Rhowch gynnig ar gyfnod hirach.",
    "show.month": "Dangos y mis hwn",
    "show.year": "Dangos eleni",
    departure: "Gadael",
    arrival: "Cyrraedd",
    duration: "Hyd",
    consumption: "Defnydd",
    batteryUsed: "Batri a ddefnyddiwyd",
    odometer: "Odomedr",
    cardDescription: "Map teithiau gyda hidlwyr cyfnod cyflym ac ystadegau o'u cymharu â'r cyfnod blaenorol",
  },
  da: {
    title: "Kørebog",
    "filter.today": "I dag",
    "filter.yesterday": "I går",
    "filter.7d": "7 dage",
    "filter.month": "Denne måned",
    "filter.lastMonth": "Sidste måned",
    "filter.year": "I år",
    "filter.custom": "Tilpasset",
    "filter.group": "Periode",
    from: "Fra",
    to: "Til",
    hours: "Timer",
    apply: "Anvend",
    backToDefault: "Tilbage til 7 dage",
    driving: "Kører",
    "live.drivingSince": "Kører siden {time}",
    "live.parked": "Parkeret",
    "live.updated": "Opdateret {ago}",
    "live.parkedFor": "Parkeret i {time}",
    "live.updatedLower": "opdateret {ago}",
    "live.follow": "Følg bilen",
    "live.following": "Følger bilen",
    "live.show": "Vis bilen",
    "live.position": "Hvor bilen er",
    distance: "Afstand",
    trips: "Ture",
    energy: "Energi",
    avgConsumption: "Gns. forbrug",
    newValue: "Ny",
    vsPrevDay: "Sammenlignet med dagen før",
    vsPrevDays: "Sammenlignet med de foregående {days} dage",
    allHistory: "Hele historikken",
    hourRange: ", kl. {from}:00–{to}:00",
    today: "I dag",
    yesterday: "I går",
    unknownPlace: "Ukendt sted",
    emptyTitle: "Ingen ture i denne periode",
    emptyBody: "Prøv en længere periode.",
    "show.month": "Vis denne måned",
    "show.year": "Vis i år",
    departure: "Afgang",
    arrival: "Ankomst",
    duration: "Varighed",
    consumption: "Forbrug",
    batteryUsed: "Brugt batteri",
    odometer: "Kilometertæller",
    cardDescription: "Kort over ture med hurtige periodefiltre og statistik sammenlignet med forrige periode",
  },
  de: {
    title: "Fahrtenbuch",
    "filter.today": "Heute",
    "filter.yesterday": "Gestern",
    "filter.7d": "7 Tage",
    "filter.month": "Dieser Monat",
    "filter.lastMonth": "Letzter Monat",
    "filter.year": "Dieses Jahr",
    "filter.custom": "Individuell",
    "filter.group": "Zeitraum",
    from: "Von",
    to: "Bis",
    hours: "Uhrzeit",
    apply: "Übernehmen",
    backToDefault: "Zurück zu 7 Tagen",
    driving: "Unterwegs",
    "live.drivingSince": "Unterwegs seit {time}",
    "live.parked": "Geparkt",
    "live.updated": "Aktualisiert {ago}",
    "live.parkedFor": "Seit {time} geparkt",
    "live.updatedLower": "aktualisiert {ago}",
    "live.follow": "Auto folgen",
    "live.following": "Auto wird verfolgt",
    "live.show": "Auto anzeigen",
    "live.position": "Standort des Autos",
    distance: "Strecke",
    trips: "Fahrten",
    energy: "Energie",
    avgConsumption: "Ø Verbrauch",
    newValue: "Neu",
    vsPrevDay: "Im Vergleich zum Vortag",
    vsPrevDays: "Im Vergleich zu den {days} Tagen davor",
    allHistory: "Gesamter Verlauf",
    hourRange: ", {from}:00 bis {to}:00 Uhr",
    today: "Heute",
    yesterday: "Gestern",
    unknownPlace: "Unbekannter Ort",
    emptyTitle: "Keine Fahrten in diesem Zeitraum",
    emptyBody: "Versuche es mit einem längeren Zeitraum.",
    "show.month": "Diesen Monat anzeigen",
    "show.year": "Dieses Jahr anzeigen",
    departure: "Start",
    arrival: "Ziel",
    duration: "Dauer",
    consumption: "Verbrauch",
    batteryUsed: "Akkuverbrauch",
    odometer: "Kilometerstand",
    cardDescription: "Fahrtenkarte mit Schnellfiltern für den Zeitraum und Statistiken im Vergleich zum Vorzeitraum",
  },
  el: {
    title: "Ημερολόγιο διαδρομών",
    "filter.today": "Σήμερα",
    "filter.yesterday": "Χθες",
    "filter.7d": "7 ημέρες",
    "filter.month": "Τρέχων μήνας",
    "filter.lastMonth": "Προηγ. μήνας",
    "filter.year": "Φέτος",
    "filter.custom": "Προσαρμογή",
    "filter.group": "Περίοδος",
    from: "Από",
    to: "Έως",
    hours: "Ώρες",
    apply: "Εφαρμογή",
    backToDefault: "Επιστροφή στις 7 ημέρες",
    driving: "Σε κίνηση",
    "live.drivingSince": "Σε κίνηση από τις {time}",
    "live.parked": "Σταθμευμένο",
    "live.updated": "Ενημερώθηκε {ago}",
    "live.parkedFor": "Σταθμευμένο εδώ και {time}",
    "live.updatedLower": "ενημερώθηκε {ago}",
    "live.follow": "Παρακολούθηση αυτοκινήτου",
    "live.following": "Γίνεται παρακολούθηση",
    "live.show": "Εμφάνιση αυτοκινήτου",
    "live.position": "Θέση αυτοκινήτου",
    distance: "Απόσταση",
    trips: "Διαδρομές",
    energy: "Ενέργεια",
    avgConsumption: "Μέση κατανάλωση",
    newValue: "Νέο",
    vsPrevDay: "Σε σύγκριση με την προηγούμενη ημέρα",
    vsPrevDays: "Σε σύγκριση με τις προηγούμενες {days} ημέρες",
    allHistory: "Όλο το ιστορικό",
    hourRange: ", από {from}:00 έως {to}:00",
    today: "Σήμερα",
    yesterday: "Χθες",
    unknownPlace: "Άγνωστη τοποθεσία",
    emptyTitle: "Δεν υπάρχουν διαδρομές σε αυτή την περίοδο",
    emptyBody: "Δοκιμάστε μεγαλύτερη περίοδο.",
    "show.month": "Εμφάνιση τρέχοντος μήνα",
    "show.year": "Εμφάνιση τρέχοντος έτους",
    departure: "Αναχώρηση",
    arrival: "Άφιξη",
    duration: "Διάρκεια",
    consumption: "Κατανάλωση",
    batteryUsed: "Χρήση μπαταρίας",
    odometer: "Χιλιομετρητής",
    cardDescription: "Χάρτης διαδρομών με γρήγορα φίλτρα περιόδου και σύγκριση με την προηγούμενη περίοδο",
  },
  eo: {
    title: "Taglibro de veturoj",
    "filter.today": "Hodiaŭ",
    "filter.yesterday": "Hieraŭ",
    "filter.7d": "7 tagoj",
    "filter.month": "Ĉi tiu monato",
    "filter.lastMonth": "Pasinta monato",
    "filter.year": "Ĉi tiu jaro",
    "filter.custom": "Propra",
    "filter.group": "Periodo",
    from: "De",
    to: "Ĝis",
    hours: "Horoj",
    apply: "Apliki",
    backToDefault: "Reen al 7 tagoj",
    driving: "Veturanta",
    "live.drivingSince": "Veturas ekde {time}",
    "live.parked": "Parkumita",
    "live.updated": "Ĝisdatigita {ago}",
    "live.parkedFor": "Parkumita jam {time}",
    "live.updatedLower": "ĝisdatigita {ago}",
    "live.follow": "Sekvi la aŭton",
    "live.following": "Sekvante la aŭton",
    "live.show": "Montri la aŭton",
    "live.position": "Kie estas la aŭto",
    distance: "Distanco",
    trips: "Veturoj",
    energy: "Energio",
    avgConsumption: "Meza konsumo",
    newValue: "Nova",
    vsPrevDay: "Kompare kun la antaŭa tago",
    vsPrevDays: "Kompare kun la antaŭaj {days} tagoj",
    allHistory: "Tuta historio",
    hourRange: ", de {from}:00 ĝis {to}:00",
    today: "Hodiaŭ",
    yesterday: "Hieraŭ",
    unknownPlace: "Nekonata loko",
    emptyTitle: "Neniuj veturoj en ĉi tiu periodo",
    emptyBody: "Provu pli longan periodon.",
    "show.month": "Montri ĉi tiun monaton",
    "show.year": "Montri ĉi tiun jaron",
    departure: "Ekiro",
    arrival: "Alveno",
    duration: "Daŭro",
    consumption: "Konsumo",
    batteryUsed: "Uzita baterio",
    odometer: "Odometro",
    cardDescription: "Mapo de veturoj kun rapidaj periodaj filtriloj kaj komparo kun la antaŭa periodo",
  },
  et: {
    title: "Sõidupäevik",
    "filter.today": "Täna",
    "filter.yesterday": "Eile",
    "filter.7d": "7 päeva",
    "filter.month": "See kuu",
    "filter.lastMonth": "Eelmine kuu",
    "filter.year": "See aasta",
    "filter.custom": "Kohandatud",
    "filter.group": "Periood",
    from: "Alates",
    to: "Kuni",
    hours: "Tunnid",
    apply: "Rakenda",
    backToDefault: "Tagasi 7 päeva juurde",
    driving: "Sõidab",
    "live.drivingSince": "Sõidab alates {time}",
    "live.parked": "Pargitud",
    "live.updated": "Uuendatud {ago}",
    "live.parkedFor": "Pargitud juba {time}",
    "live.updatedLower": "uuendatud {ago}",
    "live.follow": "Jälgi autot",
    "live.following": "Auto jälgimine",
    "live.show": "Näita autot",
    "live.position": "Auto asukoht",
    distance: "Vahemaa",
    trips: "Sõidud",
    energy: "Energia",
    avgConsumption: "Keskm. kulu",
    newValue: "Uus",
    vsPrevDay: "Võrreldes eelmise päevaga",
    vsPrevDays: "Võrreldes eelmise {days} päevaga",
    allHistory: "Kogu ajalugu",
    hourRange: ", kell {from}:00–{to}:00",
    today: "Täna",
    yesterday: "Eile",
    unknownPlace: "Tundmatu asukoht",
    emptyTitle: "Selles perioodis sõite pole",
    emptyBody: "Proovi pikemat perioodi.",
    "show.month": "Näita seda kuud",
    "show.year": "Näita seda aastat",
    departure: "Lähtekoht",
    arrival: "Sihtkoht",
    duration: "Kestus",
    consumption: "Kulu",
    batteryUsed: "Kasutatud aku",
    odometer: "Läbisõit",
    cardDescription: "Sõitude kaart perioodi kiirfiltrite ja eelmise perioodiga võrdleva statistikaga",
  },
  eu: {
    title: "Bidaien egunkaria",
    "filter.today": "Gaur",
    "filter.yesterday": "Atzo",
    "filter.7d": "7 egun",
    "filter.month": "Hilabete hau",
    "filter.lastMonth": "Aurreko hilabetea",
    "filter.year": "Urte hau",
    "filter.custom": "Pertsonalizatua",
    "filter.group": "Aldia",
    from: "Noiztik",
    to: "Noiz arte",
    hours: "Orduak",
    apply: "Aplikatu",
    backToDefault: "Itzuli 7 egunera",
    driving: "Bidean",
    "live.drivingSince": "Bidean {time}etik",
    "live.parked": "Aparkatuta",
    "live.updated": "{ago} eguneratua",
    "live.parkedFor": "{time} aparkatuta",
    "live.updatedLower": "{ago} eguneratua",
    "live.follow": "Jarraitu autoari",
    "live.following": "Autoari jarraitzen",
    "live.show": "Erakutsi autoa",
    "live.position": "Autoaren kokapena",
    distance: "Distantzia",
    trips: "Bidaiak",
    energy: "Energia",
    avgConsumption: "Batez besteko kontsumoa",
    newValue: "Berria",
    vsPrevDay: "Aurreko egunarekin alderatuta",
    vsPrevDays: "Aurreko {days} egunekin alderatuta",
    allHistory: "Historia osoa",
    hourRange: ", {from}:00etatik {to}:00etara",
    today: "Gaur",
    yesterday: "Atzo",
    unknownPlace: "Kokapen ezezaguna",
    emptyTitle: "Ez dago bidaiarik aldi honetan",
    emptyBody: "Saiatu aldi luzeago batekin.",
    "show.month": "Erakutsi hilabete hau",
    "show.year": "Erakutsi urte hau",
    departure: "Irteera",
    arrival: "Iritsiera",
    duration: "Iraupena",
    consumption: "Kontsumoa",
    batteryUsed: "Erabilitako bateria",
    odometer: "Kilometro-kontagailua",
    cardDescription: "Bidaien mapa, aldi-iragazki azkarrekin eta aurreko aldiarekin alderatutako estatistikekin",
  },
  fa: {
    title: "دفتر سفرها",
    "filter.today": "امروز",
    "filter.yesterday": "دیروز",
    "filter.7d": "۷ روز",
    "filter.month": "این ماه",
    "filter.lastMonth": "ماه گذشته",
    "filter.year": "امسال",
    "filter.custom": "سفارشی",
    "filter.group": "بازه",
    from: "از",
    to: "تا",
    hours: "ساعت‌ها",
    apply: "اعمال",
    backToDefault: "بازگشت به ۷ روز",
    driving: "در حال رانندگی",
    "live.drivingSince": "در حال رانندگی از ساعت {time}",
    "live.parked": "پارک‌شده",
    "live.updated": "به‌روزرسانی {ago}",
    "live.parkedFor": "پارک‌شده به مدت {time}",
    "live.updatedLower": "به‌روزرسانی {ago}",
    "live.follow": "دنبال کردن خودرو",
    "live.following": "در حال دنبال کردن خودرو",
    "live.show": "نمایش خودرو",
    "live.position": "موقعیت خودرو",
    distance: "مسافت",
    trips: "سفرها",
    energy: "انرژی",
    avgConsumption: "میانگین مصرف",
    newValue: "جدید",
    vsPrevDay: "در مقایسه با روز قبل",
    vsPrevDays: "در مقایسه با {days} روز پیش از آن",
    allHistory: "کل تاریخچه",
    hourRange: "، از {from}:00 تا {to}:00",
    today: "امروز",
    yesterday: "دیروز",
    unknownPlace: "مکان نامشخص",
    emptyTitle: "هیچ سفری در این بازه نیست",
    emptyBody: "بازهٔ بزرگ‌تری را امتحان کنید.",
    "show.month": "نمایش این ماه",
    "show.year": "نمایش امسال",
    departure: "مبدأ",
    arrival: "مقصد",
    duration: "مدت",
    consumption: "مصرف",
    batteryUsed: "باتری مصرف‌شده",
    odometer: "کیلومترشمار",
    cardDescription: "نقشهٔ سفرها با فیلترهای سریع بازه و آمار در مقایسه با بازهٔ قبل",
  },
  fi: {
    title: "Ajopäiväkirja",
    "filter.today": "Tänään",
    "filter.yesterday": "Eilen",
    "filter.7d": "7 päivää",
    "filter.month": "Tämä kuukausi",
    "filter.lastMonth": "Viime kuukausi",
    "filter.year": "Tämä vuosi",
    "filter.custom": "Mukautettu",
    "filter.group": "Ajanjakso",
    from: "Alku",
    to: "Loppu",
    hours: "Tunnit",
    apply: "Käytä",
    backToDefault: "Takaisin 7 päivään",
    driving: "Ajossa",
    "live.drivingSince": "Ajossa klo {time} alkaen",
    "live.parked": "Pysäköity",
    "live.updated": "Päivitetty {ago}",
    "live.parkedFor": "Pysäköitynä {time}",
    "live.updatedLower": "päivitetty {ago}",
    "live.follow": "Seuraa autoa",
    "live.following": "Seurataan autoa",
    "live.show": "Näytä auto",
    "live.position": "Auton sijainti",
    distance: "Matka",
    trips: "Matkat",
    energy: "Energia",
    avgConsumption: "Keskikulutus",
    newValue: "Uusi",
    vsPrevDay: "Edelliseen päivään verrattuna",
    vsPrevDays: "Edellisiin {days} päivään verrattuna",
    allHistory: "Koko historia",
    hourRange: ", klo {from}.00–{to}.00",
    today: "Tänään",
    yesterday: "Eilen",
    unknownPlace: "Tuntematon sijainti",
    emptyTitle: "Ei matkoja tällä ajanjaksolla",
    emptyBody: "Kokeile pidempää ajanjaksoa.",
    "show.month": "Näytä tämä kuukausi",
    "show.year": "Näytä tämä vuosi",
    departure: "Lähtö",
    arrival: "Saapuminen",
    duration: "Kesto",
    consumption: "Kulutus",
    batteryUsed: "Akkua käytetty",
    odometer: "Matkamittari",
    cardDescription: "Matkakartta, jossa on pikasuodattimet ajanjaksoille ja tilastot verrattuna edelliseen jaksoon",
  },
  fr: {
    title: "Carnet de trajets",
    "filter.today": "Aujourd'hui",
    "filter.yesterday": "Hier",
    "filter.7d": "7 jours",
    "filter.month": "Ce mois-ci",
    "filter.lastMonth": "Mois dernier",
    "filter.year": "Cette année",
    "filter.custom": "Personnalisé",
    "filter.group": "Période",
    from: "Du",
    to: "Au",
    hours: "Heures",
    apply: "Appliquer",
    backToDefault: "Revenir à 7 jours",
    driving: "En route",
    "live.drivingSince": "En route depuis {time}",
    "live.parked": "Stationnée",
    "live.updated": "Mis à jour {ago}",
    "live.parkedFor": "Stationnée depuis {time}",
    "live.updatedLower": "mis à jour {ago}",
    "live.follow": "Suivre la voiture",
    "live.following": "Suivi de la voiture",
    "live.show": "Afficher la voiture",
    "live.position": "Position de la voiture",
    distance: "Distance",
    trips: "Trajets",
    energy: "Énergie",
    avgConsumption: "Conso. moyenne",
    newValue: "Nouveau",
    vsPrevDay: "Par rapport à la veille",
    vsPrevDays: "Par rapport aux {days} jours précédents",
    allHistory: "Tout l'historique",
    hourRange: ", de {from} h à {to} h",
    today: "Aujourd'hui",
    yesterday: "Hier",
    unknownPlace: "Lieu inconnu",
    emptyTitle: "Aucun trajet sur cette période",
    emptyBody: "Essayez une période plus longue.",
    "show.month": "Voir ce mois-ci",
    "show.year": "Voir cette année",
    departure: "Départ",
    arrival: "Arrivée",
    duration: "Durée",
    consumption: "Consommation",
    batteryUsed: "Batterie utilisée",
    odometer: "Compteur kilométrique",
    cardDescription: "Carte des trajets avec filtres de période rapides et statistiques comparées à la période précédente",
  },
  fy: {
    title: "Rittenlogboek",
    "filter.today": "Hjoed",
    "filter.yesterday": "Juster",
    "filter.7d": "7 dagen",
    "filter.month": "Dizze moanne",
    "filter.lastMonth": "Foarige moanne",
    "filter.year": "Dit jier",
    "filter.custom": "Oanpast",
    "filter.group": "Perioade",
    from: "Fan",
    to: "Oant",
    hours: "Oeren",
    apply: "Tapasse",
    backToDefault: "Werom nei 7 dagen",
    driving: "Underweis",
    "live.drivingSince": "Underweis sûnt {time}",
    "live.parked": "Parkearre",
    "live.updated": "Bywurke {ago}",
    "live.parkedFor": "Al {time} parkearre",
    "live.updatedLower": "bywurke {ago}",
    "live.follow": "Folgje de auto",
    "live.following": "De auto wurdt folge",
    "live.show": "Lit de auto sjen",
    "live.position": "Wêr't de auto is",
    distance: "Ofstân",
    trips: "Ritten",
    energy: "Enerzjy",
    avgConsumption: "Gem. ferbrûk",
    newValue: "Nij",
    vsPrevDay: "Fergelike mei de foarige dei",
    vsPrevDays: "Fergelike mei de foarige {days} dagen",
    allHistory: "Hiele skiednis",
    hourRange: ", {from}:00 oant {to}:00",
    today: "Hjoed",
    yesterday: "Juster",
    unknownPlace: "Unbekend plak",
    emptyTitle: "Gjin ritten yn dizze perioade",
    emptyBody: "Besykje in langere perioade.",
    "show.month": "Dizze moanne sjen litte",
    "show.year": "Dit jier sjen litte",
    departure: "Fertrek",
    arrival: "Oankomst",
    duration: "Doer",
    consumption: "Ferbrûk",
    batteryUsed: "Batterij brûkt",
    odometer: "Kilometerstân",
    cardDescription: "Rittenkaart mei flugge perioadefilters en statistyk yn ferliking mei de foarige perioade",
  },
  ga: {
    title: "Logleabhar turas",
    "filter.today": "Inniu",
    "filter.yesterday": "Inné",
    "filter.7d": "7 lá",
    "filter.month": "An mhí seo",
    "filter.lastMonth": "An mhí seo caite",
    "filter.year": "An bhliain seo",
    "filter.custom": "Saincheaptha",
    "filter.group": "Tréimhse",
    from: "Ó",
    to: "Go",
    hours: "Uaireanta",
    apply: "Cuir i bhfeidhm",
    backToDefault: "Ar ais go 7 lá",
    driving: "Ag tiomáint",
    "live.drivingSince": "Ag tiomáint ó {time}",
    "live.parked": "Páirceáilte",
    "live.updated": "Nuashonraithe {ago}",
    "live.parkedFor": "Páirceáilte le {time}",
    "live.updatedLower": "nuashonraithe {ago}",
    "live.follow": "Lean an carr",
    "live.following": "Ag leanúint an chairr",
    "live.show": "Taispeáin an carr",
    "live.position": "Cá bhfuil an carr",
    distance: "Fad",
    trips: "Turais",
    energy: "Fuinneamh",
    avgConsumption: "Meántomhaltas",
    newValue: "Nua",
    vsPrevDay: "I gcomparáid leis an lá roimhe",
    vsPrevDays: "I gcomparáid leis an tréimhse roimhe ({days} lá)",
    allHistory: "An stair ar fad",
    hourRange: ", {from}:00 go {to}:00",
    today: "Inniu",
    yesterday: "Inné",
    unknownPlace: "Áit anaithnid",
    emptyTitle: "Níl aon turas sa tréimhse seo",
    emptyBody: "Bain triail as tréimhse níos faide.",
    "show.month": "Taispeáin an mhí seo",
    "show.year": "Taispeáin an bhliain seo",
    departure: "Imeacht",
    arrival: "Teacht",
    duration: "Fad ama",
    consumption: "Tomhaltas",
    batteryUsed: "Ceallra a úsáideadh",
    odometer: "Odaiméadar",
    cardDescription: "Léarscáil turas le scagairí tapa tréimhse agus staitisticí i gcomparáid leis an tréimhse roimhe",
  },
  gl: {
    title: "Caderno de ruta",
    "filter.today": "Hoxe",
    "filter.yesterday": "Onte",
    "filter.7d": "7 días",
    "filter.month": "Este mes",
    "filter.lastMonth": "Mes pasado",
    "filter.year": "Este ano",
    "filter.custom": "Personalizado",
    "filter.group": "Período",
    from: "Desde",
    to: "Ata",
    hours: "Horas",
    apply: "Aplicar",
    backToDefault: "Volver a 7 días",
    driving: "En ruta",
    "live.drivingSince": "En ruta desde as {time}",
    "live.parked": "Aparcado",
    "live.updated": "Actualizado {ago}",
    "live.parkedFor": "Aparcado desde hai {time}",
    "live.updatedLower": "actualizado {ago}",
    "live.follow": "Seguir o coche",
    "live.following": "Seguindo o coche",
    "live.show": "Ver o coche",
    "live.position": "Onde está o coche",
    distance: "Distancia",
    trips: "Traxectos",
    energy: "Enerxía",
    avgConsumption: "Consumo medio",
    newValue: "Novo",
    vsPrevDay: "Comparado co día anterior",
    vsPrevDays: "Comparado cos {days} días anteriores",
    allHistory: "Todo o historial",
    hourRange: ", das {from}:00 ás {to}:00",
    today: "Hoxe",
    yesterday: "Onte",
    unknownPlace: "Localización descoñecida",
    emptyTitle: "Non hai traxectos neste período",
    emptyBody: "Proba cun período máis amplo.",
    "show.month": "Ver este mes",
    "show.year": "Ver este ano",
    departure: "Saída",
    arrival: "Chegada",
    duration: "Duración",
    consumption: "Consumo",
    batteryUsed: "Batería usada",
    odometer: "Odómetro",
    cardDescription: "Mapa de traxectos con filtros rápidos de período e estatísticas comparadas co período anterior",
  },
  he: {
    title: "יומן נסיעות",
    "filter.today": "היום",
    "filter.yesterday": "אתמול",
    "filter.7d": "7 ימים",
    "filter.month": "החודש",
    "filter.lastMonth": "החודש שעבר",
    "filter.year": "השנה",
    "filter.custom": "מותאם אישית",
    "filter.group": "תקופה",
    from: "מתאריך",
    to: "עד תאריך",
    hours: "שעות",
    apply: "החל",
    backToDefault: "חזרה ל-7 ימים",
    driving: "בנסיעה",
    "live.drivingSince": "בנסיעה מאז {time}",
    "live.parked": "חונה",
    "live.updated": "עודכן {ago}",
    "live.parkedFor": "חונה כבר {time}",
    "live.updatedLower": "עודכן {ago}",
    "live.follow": "מעקב אחר הרכב",
    "live.following": "עוקב אחר הרכב",
    "live.show": "הצג את הרכב",
    "live.position": "מיקום הרכב",
    distance: "מרחק",
    trips: "נסיעות",
    energy: "אנרגיה",
    avgConsumption: "צריכה ממוצעת",
    newValue: "חדש",
    vsPrevDay: "בהשוואה ליום הקודם",
    vsPrevDays: "בהשוואה ל-{days} הימים הקודמים",
    allHistory: "כל ההיסטוריה",
    hourRange: ", מ-{from}:00 עד {to}:00",
    today: "היום",
    yesterday: "אתמול",
    unknownPlace: "מיקום לא ידוע",
    emptyTitle: "אין נסיעות בתקופה זו",
    emptyBody: "נסו תקופה רחבה יותר.",
    "show.month": "הצג את החודש",
    "show.year": "הצג את השנה",
    departure: "יציאה",
    arrival: "הגעה",
    duration: "משך",
    consumption: "צריכה",
    batteryUsed: "סוללה שנוצלה",
    odometer: "מד מרחק",
    cardDescription: "מפת נסיעות עם מסנני תקופה מהירים וסטטיסטיקה בהשוואה לתקופה הקודמת",
  },
  hi: {
    title: "यात्रा लॉगबुक",
    "filter.today": "आज",
    "filter.yesterday": "कल",
    "filter.7d": "7 दिन",
    "filter.month": "इस महीने",
    "filter.lastMonth": "पिछला महीना",
    "filter.year": "इस साल",
    "filter.custom": "कस्टम",
    "filter.group": "अवधि",
    from: "से",
    to: "तक",
    hours: "घंटे",
    apply: "लागू करें",
    backToDefault: "7 दिन पर वापस जाएँ",
    driving: "चल रही है",
    "live.drivingSince": "{time} से चल रही है",
    "live.parked": "पार्क है",
    "live.updated": "{ago} अपडेट हुआ",
    "live.parkedFor": "{time} से पार्क है",
    "live.updatedLower": "{ago} अपडेट हुआ",
    "live.follow": "कार को फ़ॉलो करें",
    "live.following": "कार को फ़ॉलो किया जा रहा है",
    "live.show": "कार दिखाएँ",
    "live.position": "कार कहाँ है",
    distance: "दूरी",
    trips: "यात्राएँ",
    energy: "ऊर्जा",
    avgConsumption: "औसत खपत",
    newValue: "नया",
    vsPrevDay: "पिछले दिन की तुलना में",
    vsPrevDays: "पिछले {days} दिनों की तुलना में",
    allHistory: "पूरा इतिहास",
    hourRange: ", {from}:00 से {to}:00 तक",
    today: "आज",
    yesterday: "कल",
    unknownPlace: "अज्ञात स्थान",
    emptyTitle: "इस अवधि में कोई यात्रा नहीं",
    emptyBody: "बड़ी अवधि चुनकर देखें।",
    "show.month": "यह महीना दिखाएँ",
    "show.year": "यह साल दिखाएँ",
    departure: "प्रस्थान",
    arrival: "आगमन",
    duration: "समय",
    consumption: "खपत",
    batteryUsed: "इस्तेमाल हुई बैटरी",
    odometer: "ओडोमीटर",
    cardDescription: "यात्राओं का नक्शा, अवधि के त्वरित फ़िल्टर और पिछली अवधि से तुलना वाले आँकड़े",
  },
  hr: {
    title: "Dnevnik vožnji",
    "filter.today": "Danas",
    "filter.yesterday": "Jučer",
    "filter.7d": "7 dana",
    "filter.month": "Ovaj mjesec",
    "filter.lastMonth": "Prošli mjesec",
    "filter.year": "Ova godina",
    "filter.custom": "Prilagođeno",
    "filter.group": "Razdoblje",
    from: "Od",
    to: "Do",
    hours: "Sati",
    apply: "Primijeni",
    backToDefault: "Natrag na 7 dana",
    driving: "U vožnji",
    "live.drivingSince": "U vožnji od {time}",
    "live.parked": "Parkiran",
    "live.updated": "Ažurirano {ago}",
    "live.parkedFor": "Parkiran već {time}",
    "live.updatedLower": "ažurirano {ago}",
    "live.follow": "Prati automobil",
    "live.following": "Praćenje automobila",
    "live.show": "Prikaži automobil",
    "live.position": "Gdje je automobil",
    distance: "Udaljenost",
    trips: "Vožnje",
    energy: "Energija",
    avgConsumption: "Prosj. potrošnja",
    newValue: "Novo",
    vsPrevDay: "U usporedbi s prethodnim danom",
    vsPrevDays: "U usporedbi s prethodnim razdobljem (broj dana: {days})",
    allHistory: "Cijela povijest",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Danas",
    yesterday: "Jučer",
    unknownPlace: "Nepoznata lokacija",
    emptyTitle: "Nema vožnji u ovom razdoblju",
    emptyBody: "Pokušajte s duljim razdobljem.",
    "show.month": "Prikaži ovaj mjesec",
    "show.year": "Prikaži ovu godinu",
    departure: "Polazak",
    arrival: "Dolazak",
    duration: "Trajanje",
    consumption: "Potrošnja",
    batteryUsed: "Potrošena baterija",
    odometer: "Kilometraža",
    cardDescription: "Karta vožnji s brzim filtrima razdoblja i usporedbom s prethodnim razdobljem",
  },
  hu: {
    title: "Útnapló",
    "filter.today": "Ma",
    "filter.yesterday": "Tegnap",
    "filter.7d": "7 nap",
    "filter.month": "Ez a hónap",
    "filter.lastMonth": "Előző hónap",
    "filter.year": "Ez az év",
    "filter.custom": "Egyéni",
    "filter.group": "Időszak",
    from: "Ettől",
    to: "Eddig",
    hours: "Órák",
    apply: "Alkalmaz",
    backToDefault: "Vissza a 7 napra",
    driving: "Úton",
    "live.drivingSince": "{time} óta úton",
    "live.parked": "Parkol",
    "live.updated": "Frissítve {ago}",
    "live.parkedFor": "{time} óta parkol",
    "live.updatedLower": "frissítve {ago}",
    "live.follow": "Autó követése",
    "live.following": "Követi az autót",
    "live.show": "Autó megjelenítése",
    "live.position": "Hol van az autó",
    distance: "Távolság",
    trips: "Utak",
    energy: "Energia",
    avgConsumption: "Átl. fogyasztás",
    newValue: "Új",
    vsPrevDay: "Az előző naphoz képest",
    vsPrevDays: "Az előző {days} naphoz képest",
    allHistory: "Teljes előzmény",
    hourRange: ", {from}:00 és {to}:00 között",
    today: "Ma",
    yesterday: "Tegnap",
    unknownPlace: "Ismeretlen hely",
    emptyTitle: "Nincs út ebben az időszakban",
    emptyBody: "Válassz hosszabb időszakot.",
    "show.month": "Mutasd ezt a hónapot",
    "show.year": "Mutasd ezt az évet",
    departure: "Indulás",
    arrival: "Érkezés",
    duration: "Időtartam",
    consumption: "Fogyasztás",
    batteryUsed: "Felhasznált akkumulátor",
    odometer: "Kilométeróra",
    cardDescription: "Úttérkép gyors időszakszűrőkkel és az előző időszakkal való összevetéssel",
  },
  hy: {
    title: "Ուղևորությունների մատյան",
    "filter.today": "Այսօր",
    "filter.yesterday": "Երեկ",
    "filter.7d": "7 օր",
    "filter.month": "Այս ամիս",
    "filter.lastMonth": "Նախորդ ամիս",
    "filter.year": "Այս տարի",
    "filter.custom": "Ընտրովի",
    "filter.group": "Ժամանակահատված",
    from: "Սկիզբ",
    to: "Ավարտ",
    hours: "Ժամեր",
    apply: "Կիրառել",
    backToDefault: "Վերադառնալ 7 օրին",
    driving: "Ճանապարհին",
    "live.drivingSince": "Ճանապարհին է {time}-ից",
    "live.parked": "Կայանված",
    "live.updated": "Թարմացվել է {ago}",
    "live.parkedFor": "Կայանված է {time}",
    "live.updatedLower": "թարմացվել է {ago}",
    "live.follow": "Հետևել մեքենային",
    "live.following": "Հետևում ենք մեքենային",
    "live.show": "Ցույց տալ մեքենան",
    "live.position": "Որտեղ է մեքենան",
    distance: "Հեռավորություն",
    trips: "Ուղևորություններ",
    energy: "Էներգիա",
    avgConsumption: "Միջին ծախս",
    newValue: "Նոր",
    vsPrevDay: "Նախորդ օրվա համեմատ",
    vsPrevDays: "Նախորդ {days} օրվա համեմատ",
    allHistory: "Ամբողջ պատմությունը",
    hourRange: ", {from}:00-ից մինչև {to}:00",
    today: "Այսօր",
    yesterday: "Երեկ",
    unknownPlace: "Անհայտ վայր",
    emptyTitle: "Այս ժամանակահատվածում ուղևորություններ չկան",
    emptyBody: "Փորձեք ավելի երկար ժամանակահատված։",
    "show.month": "Ցույց տալ այս ամիսը",
    "show.year": "Ցույց տալ այս տարին",
    departure: "Մեկնում",
    arrival: "Ժամանում",
    duration: "Տևողություն",
    consumption: "Ծախս",
    batteryUsed: "Օգտագործված մարտկոց",
    odometer: "Օդոմետր",
    cardDescription: "Ուղևորությունների քարտեզ՝ ժամանակահատվածի արագ ֆիլտրերով և նախորդ ժամանակահատվածի հետ համեմատությամբ",
  },
  id: {
    title: "Catatan perjalanan",
    "filter.today": "Hari ini",
    "filter.yesterday": "Kemarin",
    "filter.7d": "7 hari",
    "filter.month": "Bulan ini",
    "filter.lastMonth": "Bulan lalu",
    "filter.year": "Tahun ini",
    "filter.custom": "Kustom",
    "filter.group": "Periode",
    from: "Dari",
    to: "Sampai",
    hours: "Jam",
    apply: "Terapkan",
    backToDefault: "Kembali ke 7 hari",
    driving: "Berkendara",
    "live.drivingSince": "Berkendara sejak {time}",
    "live.parked": "Parkir",
    "live.updated": "Diperbarui {ago}",
    "live.parkedFor": "Parkir selama {time}",
    "live.updatedLower": "diperbarui {ago}",
    "live.follow": "Ikuti mobil",
    "live.following": "Mengikuti mobil",
    "live.show": "Tampilkan mobil",
    "live.position": "Lokasi mobil",
    distance: "Jarak",
    trips: "Perjalanan",
    energy: "Energi",
    avgConsumption: "Konsumsi rata-rata",
    newValue: "Baru",
    vsPrevDay: "Dibandingkan hari sebelumnya",
    vsPrevDays: "Dibandingkan {days} hari sebelumnya",
    allHistory: "Semua riwayat",
    hourRange: ", pukul {from}.00–{to}.00",
    today: "Hari ini",
    yesterday: "Kemarin",
    unknownPlace: "Lokasi tidak diketahui",
    emptyTitle: "Tidak ada perjalanan di periode ini",
    emptyBody: "Coba periode yang lebih panjang.",
    "show.month": "Tampilkan bulan ini",
    "show.year": "Tampilkan tahun ini",
    departure: "Asal",
    arrival: "Tujuan",
    duration: "Durasi",
    consumption: "Konsumsi",
    batteryUsed: "Baterai terpakai",
    odometer: "Odometer",
    cardDescription: "Peta perjalanan dengan filter periode cepat dan statistik dibandingkan periode sebelumnya",
  },
  is: {
    title: "Akstursdagbók",
    "filter.today": "Í dag",
    "filter.yesterday": "Í gær",
    "filter.7d": "7 dagar",
    "filter.month": "Þessi mánuður",
    "filter.lastMonth": "Síðasti mánuður",
    "filter.year": "Þetta ár",
    "filter.custom": "Sérsniðið",
    "filter.group": "Tímabil",
    from: "Frá",
    to: "Til",
    hours: "Klukkustundir",
    apply: "Nota",
    backToDefault: "Aftur í 7 daga",
    driving: "Á ferð",
    "live.drivingSince": "Á ferð frá kl. {time}",
    "live.parked": "Í stæði",
    "live.updated": "Uppfært {ago}",
    "live.parkedFor": "Í stæði í {time}",
    "live.updatedLower": "uppfært {ago}",
    "live.follow": "Fylgja bílnum",
    "live.following": "Fylgir bílnum",
    "live.show": "Sýna bílinn",
    "live.position": "Hvar bíllinn er",
    distance: "Vegalengd",
    trips: "Ferðir",
    energy: "Orka",
    avgConsumption: "Meðalnotkun",
    newValue: "Nýtt",
    vsPrevDay: "Miðað við daginn á undan",
    vsPrevDays: "Miðað við fyrra tímabil ({days} d.)",
    allHistory: "Öll sagan",
    hourRange: ", kl. {from}:00–{to}:00",
    today: "Í dag",
    yesterday: "Í gær",
    unknownPlace: "Óþekkt staðsetning",
    emptyTitle: "Engar ferðir á þessu tímabili",
    emptyBody: "Prófaðu lengra tímabil.",
    "show.month": "Sýna þennan mánuð",
    "show.year": "Sýna þetta ár",
    departure: "Brottför",
    arrival: "Koma",
    duration: "Tímalengd",
    consumption: "Notkun",
    batteryUsed: "Rafhlaða notuð",
    odometer: "Kílómetrastaða",
    cardDescription: "Kort af ferðum með flýtisíum fyrir tímabil og tölfræði miðað við fyrra tímabil",
  },
  it: {
    title: "Diario di bordo",
    "filter.today": "Oggi",
    "filter.yesterday": "Ieri",
    "filter.7d": "7 giorni",
    "filter.month": "Questo mese",
    "filter.lastMonth": "Mese scorso",
    "filter.year": "Quest'anno",
    "filter.custom": "Personalizzato",
    "filter.group": "Periodo",
    from: "Dal",
    to: "Al",
    hours: "Ore",
    apply: "Applica",
    backToDefault: "Torna a 7 giorni",
    driving: "In viaggio",
    "live.drivingSince": "In viaggio dalle {time}",
    "live.parked": "Parcheggiata",
    "live.updated": "Aggiornato {ago}",
    "live.parkedFor": "Parcheggiata da {time}",
    "live.updatedLower": "aggiornato {ago}",
    "live.follow": "Segui l'auto",
    "live.following": "Stai seguendo l'auto",
    "live.show": "Mostra l'auto",
    "live.position": "Posizione dell'auto",
    distance: "Distanza",
    trips: "Viaggi",
    energy: "Energia",
    avgConsumption: "Consumo medio",
    newValue: "Nuovo",
    vsPrevDay: "Rispetto al giorno prima",
    vsPrevDays: "Rispetto ai {days} giorni precedenti",
    allHistory: "Tutto lo storico",
    hourRange: ", dalle {from}:00 alle {to}:00",
    today: "Oggi",
    yesterday: "Ieri",
    unknownPlace: "Luogo sconosciuto",
    emptyTitle: "Nessun viaggio in questo periodo",
    emptyBody: "Prova un periodo più ampio.",
    "show.month": "Mostra questo mese",
    "show.year": "Mostra quest'anno",
    departure: "Partenza",
    arrival: "Arrivo",
    duration: "Durata",
    consumption: "Consumo",
    batteryUsed: "Batteria usata",
    odometer: "Contachilometri",
    cardDescription: "Mappa dei viaggi con filtri rapidi per periodo e statistiche a confronto con il periodo precedente",
  },
  ja: {
    title: "走行記録",
    "filter.today": "今日",
    "filter.yesterday": "昨日",
    "filter.7d": "7日間",
    "filter.month": "今月",
    "filter.lastMonth": "先月",
    "filter.year": "今年",
    "filter.custom": "カスタム",
    "filter.group": "期間",
    from: "開始",
    to: "終了",
    hours: "時間",
    apply: "適用",
    backToDefault: "7日間に戻る",
    driving: "走行中",
    "live.drivingSince": "{time} から走行中",
    "live.parked": "駐車中",
    "live.updated": "{ago}に更新",
    "live.parkedFor": "{time} 駐車中",
    "live.updatedLower": "{ago}に更新",
    "live.follow": "車を追跡",
    "live.following": "車を追跡中",
    "live.show": "車を表示",
    "live.position": "車の現在地",
    distance: "距離",
    trips: "走行回数",
    energy: "エネルギー",
    avgConsumption: "平均電費",
    newValue: "新規",
    vsPrevDay: "前日との比較",
    vsPrevDays: "前の {days} 日間との比較",
    allHistory: "全履歴",
    hourRange: "、{from}:00〜{to}:00",
    today: "今日",
    yesterday: "昨日",
    unknownPlace: "不明な場所",
    emptyTitle: "この期間の走行はありません",
    emptyBody: "期間を広げてみてください。",
    "show.month": "今月を表示",
    "show.year": "今年を表示",
    departure: "出発",
    arrival: "到着",
    duration: "所要時間",
    consumption: "電費",
    batteryUsed: "バッテリー使用量",
    odometer: "オドメーター",
    cardDescription: "期間のクイックフィルターと前期間との比較統計を備えた走行マップ",
  },
  ka: {
    title: "მგზავრობების ჟურნალი",
    "filter.today": "დღეს",
    "filter.yesterday": "გუშინ",
    "filter.7d": "7 დღე",
    "filter.month": "ეს თვე",
    "filter.lastMonth": "წინა თვე",
    "filter.year": "ეს წელი",
    "filter.custom": "სხვა პერიოდი",
    "filter.group": "პერიოდი",
    from: "დასაწყისი",
    to: "დასასრული",
    hours: "საათები",
    apply: "გამოყენება",
    backToDefault: "7 დღეზე დაბრუნება",
    driving: "გზაშია",
    "live.drivingSince": "გზაშია {time}-დან",
    "live.parked": "გაჩერებულია",
    "live.updated": "განახლდა {ago}",
    "live.parkedFor": "გაჩერებულია {time}",
    "live.updatedLower": "განახლდა {ago}",
    "live.follow": "მანქანის მიყოლა",
    "live.following": "მანქანას მივყვებით",
    "live.show": "მანქანის ჩვენება",
    "live.position": "სად არის მანქანა",
    distance: "მანძილი",
    trips: "მგზავრობები",
    energy: "ენერგია",
    avgConsumption: "საშ. ხარჯი",
    newValue: "ახალი",
    vsPrevDay: "წინა დღესთან შედარებით",
    vsPrevDays: "წინა {days} დღესთან შედარებით",
    allHistory: "მთელი ისტორია",
    hourRange: ", {from}:00-დან {to}:00-მდე",
    today: "დღეს",
    yesterday: "გუშინ",
    unknownPlace: "უცნობი მდებარეობა",
    emptyTitle: "ამ პერიოდში მგზავრობები არ არის",
    emptyBody: "სცადეთ უფრო გრძელი პერიოდი.",
    "show.month": "ამ თვის ჩვენება",
    "show.year": "ამ წლის ჩვენება",
    departure: "გასვლა",
    arrival: "ჩასვლა",
    duration: "ხანგრძლივობა",
    consumption: "ხარჯი",
    batteryUsed: "დახარჯული ბატარეა",
    odometer: "ოდომეტრი",
    cardDescription: "მგზავრობების რუკა პერიოდის სწრაფი ფილტრებით და წინა პერიოდთან შედარებით",
  },
  ko: {
    title: "주행 기록",
    "filter.today": "오늘",
    "filter.yesterday": "어제",
    "filter.7d": "7일",
    "filter.month": "이번 달",
    "filter.lastMonth": "지난달",
    "filter.year": "올해",
    "filter.custom": "사용자 지정",
    "filter.group": "기간",
    from: "시작",
    to: "종료",
    hours: "시간",
    apply: "적용",
    backToDefault: "7일로 돌아가기",
    driving: "주행 중",
    "live.drivingSince": "{time}부터 주행 중",
    "live.parked": "주차 중",
    "live.updated": "{ago} 업데이트됨",
    "live.parkedFor": "{time}째 주차 중",
    "live.updatedLower": "{ago} 업데이트됨",
    "live.follow": "차량 따라가기",
    "live.following": "차량 따라가는 중",
    "live.show": "차량 보기",
    "live.position": "차량 위치",
    distance: "거리",
    trips: "주행 횟수",
    energy: "에너지",
    avgConsumption: "평균 소비량",
    newValue: "신규",
    vsPrevDay: "전날 대비",
    vsPrevDays: "이전 {days}일 대비",
    allHistory: "전체 기록",
    hourRange: ", {from}:00~{to}:00",
    today: "오늘",
    yesterday: "어제",
    unknownPlace: "알 수 없는 위치",
    emptyTitle: "이 기간에는 주행 기록이 없습니다",
    emptyBody: "기간을 넓혀 보세요.",
    "show.month": "이번 달 보기",
    "show.year": "올해 보기",
    departure: "출발",
    arrival: "도착",
    duration: "소요 시간",
    consumption: "소비량",
    batteryUsed: "배터리 사용량",
    odometer: "누적 주행거리",
    cardDescription: "빠른 기간 필터와 이전 기간 대비 통계를 갖춘 주행 지도",
  },
  lb: {
    title: "Fahrtebuch",
    "filter.today": "Haut",
    "filter.yesterday": "Gëschter",
    "filter.7d": "7 Deeg",
    "filter.month": "Dëse Mount",
    "filter.lastMonth": "Leschte Mount",
    "filter.year": "Dëst Joer",
    "filter.custom": "Personaliséiert",
    "filter.group": "Zäitraum",
    from: "Vun",
    to: "Bis",
    hours: "Stonnen",
    apply: "Iwwerhuelen",
    backToDefault: "Zréck op 7 Deeg",
    driving: "Ënnerwee",
    "live.drivingSince": "Ënnerwee zënter {time}",
    "live.parked": "Geparkt",
    "live.updated": "Aktualiséiert {ago}",
    "live.parkedFor": "Zënter {time} geparkt",
    "live.updatedLower": "aktualiséiert {ago}",
    "live.follow": "Auto suivéieren",
    "live.following": "Auto gëtt suivéiert",
    "live.show": "Auto weisen",
    "live.position": "Wou den Auto ass",
    distance: "Distanz",
    trips: "Fahrten",
    energy: "Energie",
    avgConsumption: "Ø Verbrauch",
    newValue: "Nei",
    vsPrevDay: "Am Verglach zum Dag virdrun",
    vsPrevDays: "Am Verglach zu de {days} Deeg virdrun",
    allHistory: "Ganzen Historique",
    hourRange: ", {from}:00 bis {to}:00 Auer",
    today: "Haut",
    yesterday: "Gëschter",
    unknownPlace: "Onbekannte Plaz",
    emptyTitle: "Keng Fahrten an dësem Zäitraum",
    emptyBody: "Probéier e méi laangen Zäitraum.",
    "show.month": "Dëse Mount weisen",
    "show.year": "Dëst Joer weisen",
    departure: "Start",
    arrival: "Zil",
    duration: "Dauer",
    consumption: "Verbrauch",
    batteryUsed: "Batterieverbrauch",
    odometer: "Kilometerstand",
    cardDescription: "Kaart vun de Fahrte mat séiere Filtere fir den Zäitraum a Statistiken am Verglach zum Zäitraum virdrun",
  },
  lt: {
    title: "Kelionių žurnalas",
    "filter.today": "Šiandien",
    "filter.yesterday": "Vakar",
    "filter.7d": "7 dienos",
    "filter.month": "Šis mėnuo",
    "filter.lastMonth": "Praėjęs mėnuo",
    "filter.year": "Šie metai",
    "filter.custom": "Pasirinktinis",
    "filter.group": "Laikotarpis",
    from: "Nuo",
    to: "Iki",
    hours: "Valandos",
    apply: "Taikyti",
    backToDefault: "Grįžti į 7 dienas",
    driving: "Važiuoja",
    "live.drivingSince": "Važiuoja nuo {time}",
    "live.parked": "Stovi",
    "live.updated": "Atnaujinta {ago}",
    "live.parkedFor": "Stovi {time}",
    "live.updatedLower": "atnaujinta {ago}",
    "live.follow": "Sekti automobilį",
    "live.following": "Automobilis sekamas",
    "live.show": "Rodyti automobilį",
    "live.position": "Kur yra automobilis",
    distance: "Atstumas",
    trips: "Kelionės",
    energy: "Energija",
    avgConsumption: "Vid. sąnaudos",
    newValue: "Nauja",
    vsPrevDay: "Palyginti su ankstesne diena",
    vsPrevDays: "Palyginti su ankstesniu laikotarpiu ({days} d.)",
    allHistory: "Visa istorija",
    hourRange: ", nuo {from}:00 iki {to}:00",
    today: "Šiandien",
    yesterday: "Vakar",
    unknownPlace: "Nežinoma vieta",
    emptyTitle: "Šiuo laikotarpiu kelionių nėra",
    emptyBody: "Pabandykite ilgesnį laikotarpį.",
    "show.month": "Rodyti šį mėnesį",
    "show.year": "Rodyti šiuos metus",
    departure: "Išvykimas",
    arrival: "Atvykimas",
    duration: "Trukmė",
    consumption: "Sąnaudos",
    batteryUsed: "Sunaudota baterijos",
    odometer: "Odometras",
    cardDescription: "Kelionių žemėlapis su sparčiaisiais laikotarpio filtrais ir statistika, palyginta su ankstesniu laikotarpiu",
  },
  lv: {
    title: "Braucienu žurnāls",
    "filter.today": "Šodien",
    "filter.yesterday": "Vakar",
    "filter.7d": "7 dienas",
    "filter.month": "Šis mēnesis",
    "filter.lastMonth": "Iepriekšējais mēnesis",
    "filter.year": "Šis gads",
    "filter.custom": "Pielāgots",
    "filter.group": "Periods",
    from: "No",
    to: "Līdz",
    hours: "Stundas",
    apply: "Lietot",
    backToDefault: "Atpakaļ uz 7 dienām",
    driving: "Brauc",
    "live.drivingSince": "Brauc kopš {time}",
    "live.parked": "Stāv",
    "live.updated": "Atjaunināts {ago}",
    "live.parkedFor": "Stāv {time}",
    "live.updatedLower": "atjaunināts {ago}",
    "live.follow": "Sekot automašīnai",
    "live.following": "Seko automašīnai",
    "live.show": "Rādīt automašīnu",
    "live.position": "Kur atrodas automašīna",
    distance: "Attālums",
    trips: "Braucieni",
    energy: "Enerģija",
    avgConsumption: "Vid. patēriņš",
    newValue: "Jauns",
    vsPrevDay: "Salīdzinot ar iepriekšējo dienu",
    vsPrevDays: "Salīdzinot ar iepriekšējo periodu ({days} d.)",
    allHistory: "Visa vēsture",
    hourRange: ", no {from}:00 līdz {to}:00",
    today: "Šodien",
    yesterday: "Vakar",
    unknownPlace: "Nezināma vieta",
    emptyTitle: "Šajā periodā nav braucienu",
    emptyBody: "Izmēģiniet garāku periodu.",
    "show.month": "Rādīt šo mēnesi",
    "show.year": "Rādīt šo gadu",
    departure: "Izbraukšana",
    arrival: "Ierašanās",
    duration: "Ilgums",
    consumption: "Patēriņš",
    batteryUsed: "Izlietotais akumulators",
    odometer: "Odometrs",
    cardDescription: "Braucienu karte ar ātrajiem perioda filtriem un statistiku salīdzinājumā ar iepriekšējo periodu",
  },
  mk: {
    title: "Дневник на патувања",
    "filter.today": "Денес",
    "filter.yesterday": "Вчера",
    "filter.7d": "7 дена",
    "filter.month": "Овој месец",
    "filter.lastMonth": "Минатиот месец",
    "filter.year": "Оваа година",
    "filter.custom": "Друг период",
    "filter.group": "Период",
    from: "Од",
    to: "До",
    hours: "Часови",
    apply: "Примени",
    backToDefault: "Назад на 7 дена",
    driving: "Во движење",
    "live.drivingSince": "Во движење од {time}",
    "live.parked": "Паркиран",
    "live.updated": "Ажурирано {ago}",
    "live.parkedFor": "Паркиран веќе {time}",
    "live.updatedLower": "ажурирано {ago}",
    "live.follow": "Следи го автомобилот",
    "live.following": "Се следи автомобилот",
    "live.show": "Прикажи го автомобилот",
    "live.position": "Каде е автомобилот",
    distance: "Растојание",
    trips: "Патувања",
    energy: "Енергија",
    avgConsumption: "Прос. потрошувачка",
    newValue: "Ново",
    vsPrevDay: "Во споредба со претходниот ден",
    vsPrevDays: "Во споредба со претходните {days} дена",
    allHistory: "Целата историја",
    hourRange: ", од {from}:00 до {to}:00",
    today: "Денес",
    yesterday: "Вчера",
    unknownPlace: "Непозната локација",
    emptyTitle: "Нема патувања во овој период",
    emptyBody: "Пробајте со подолг период.",
    "show.month": "Прикажи го овој месец",
    "show.year": "Прикажи ја оваа година",
    departure: "Поаѓање",
    arrival: "Пристигнување",
    duration: "Времетраење",
    consumption: "Потрошувачка",
    batteryUsed: "Искористена батерија",
    odometer: "Одометар",
    cardDescription: "Мапа на патувањата со брзи филтри по период и споредба со претходниот период",
  },
  ml: {
    title: "യാത്രാ ലോഗ്ബുക്ക്",
    "filter.today": "ഇന്ന്",
    "filter.yesterday": "ഇന്നലെ",
    "filter.7d": "7 ദിവസം",
    "filter.month": "ഈ മാസം",
    "filter.lastMonth": "കഴിഞ്ഞ മാസം",
    "filter.year": "ഈ വർഷം",
    "filter.custom": "ഇഷ്‌ടാനുസൃതം",
    "filter.group": "കാലയളവ്",
    from: "മുതൽ",
    to: "വരെ",
    hours: "മണിക്കൂർ",
    apply: "പ്രയോഗിക്കുക",
    backToDefault: "7 ദിവസത്തിലേക്ക് മടങ്ങുക",
    driving: "യാത്രയിൽ",
    "live.drivingSince": "{time} മുതൽ യാത്രയിൽ",
    "live.parked": "പാർക്ക് ചെയ്‌തിരിക്കുന്നു",
    "live.updated": "{ago} അപ്‌ഡേറ്റ് ചെയ്‌തു",
    "live.parkedFor": "പാർക്ക് ചെയ്‌തിട്ട് {time}",
    "live.updatedLower": "{ago} അപ്‌ഡേറ്റ് ചെയ്‌തു",
    "live.follow": "കാർ പിന്തുടരുക",
    "live.following": "കാർ പിന്തുടരുന്നു",
    "live.show": "കാർ കാണിക്കുക",
    "live.position": "കാർ എവിടെയാണ്",
    distance: "ദൂരം",
    trips: "യാത്രകൾ",
    energy: "ഊർജ്ജം",
    avgConsumption: "ശരാശരി ഉപഭോഗം",
    newValue: "പുതിയത്",
    vsPrevDay: "മുൻ ദിവസവുമായി താരതമ്യം ചെയ്യുമ്പോൾ",
    vsPrevDays: "മുമ്പത്തെ {days} ദിവസവുമായി താരതമ്യം ചെയ്യുമ്പോൾ",
    allHistory: "മുഴുവൻ ചരിത്രം",
    hourRange: ", {from}:00 മുതൽ {to}:00 വരെ",
    today: "ഇന്ന്",
    yesterday: "ഇന്നലെ",
    unknownPlace: "അജ്ഞാത സ്ഥലം",
    emptyTitle: "ഈ കാലയളവിൽ യാത്രകളില്ല",
    emptyBody: "കൂടുതൽ ദൈർഘ്യമുള്ള കാലയളവ് പരീക്ഷിക്കുക.",
    "show.month": "ഈ മാസം കാണിക്കുക",
    "show.year": "ഈ വർഷം കാണിക്കുക",
    departure: "പുറപ്പെടൽ",
    arrival: "എത്തിച്ചേരൽ",
    duration: "ദൈർഘ്യം",
    consumption: "ഉപഭോഗം",
    batteryUsed: "ഉപയോഗിച്ച ബാറ്ററി",
    odometer: "ഓഡോമീറ്റർ",
    cardDescription: "പെട്ടെന്നുള്ള കാലയളവ് ഫിൽട്ടറുകളും മുൻ കാലയളവുമായുള്ള താരതമ്യ സ്ഥിതിവിവരക്കണക്കുകളും ഉള്ള യാത്രാ മാപ്പ്",
  },
  nb: {
    title: "Kjørebok",
    "filter.today": "I dag",
    "filter.yesterday": "I går",
    "filter.7d": "7 dager",
    "filter.month": "Denne måneden",
    "filter.lastMonth": "Forrige måned",
    "filter.year": "I år",
    "filter.custom": "Egendefinert",
    "filter.group": "Periode",
    from: "Fra",
    to: "Til",
    hours: "Timer",
    apply: "Bruk",
    backToDefault: "Tilbake til 7 dager",
    driving: "Kjører",
    "live.drivingSince": "Kjører siden {time}",
    "live.parked": "Parkert",
    "live.updated": "Oppdatert {ago}",
    "live.parkedFor": "Parkert i {time}",
    "live.updatedLower": "oppdatert {ago}",
    "live.follow": "Følg bilen",
    "live.following": "Følger bilen",
    "live.show": "Vis bilen",
    "live.position": "Hvor bilen er",
    distance: "Distanse",
    trips: "Turer",
    energy: "Energi",
    avgConsumption: "Snittforbruk",
    newValue: "Ny",
    vsPrevDay: "Sammenlignet med dagen før",
    vsPrevDays: "Sammenlignet med de {days} foregående dagene",
    allHistory: "Hele historikken",
    hourRange: ", kl. {from}:00–{to}:00",
    today: "I dag",
    yesterday: "I går",
    unknownPlace: "Ukjent sted",
    emptyTitle: "Ingen turer i denne perioden",
    emptyBody: "Prøv en lengre periode.",
    "show.month": "Vis denne måneden",
    "show.year": "Vis i år",
    departure: "Avreise",
    arrival: "Ankomst",
    duration: "Varighet",
    consumption: "Forbruk",
    batteryUsed: "Batteri brukt",
    odometer: "Kilometerstand",
    cardDescription: "Kart over turer med hurtigfiltre for periode og statistikk sammenlignet med forrige periode",
  },
  nl: {
    title: "Rittenregistratie",
    "filter.today": "Vandaag",
    "filter.yesterday": "Gisteren",
    "filter.7d": "7 dagen",
    "filter.month": "Deze maand",
    "filter.lastMonth": "Vorige maand",
    "filter.year": "Dit jaar",
    "filter.custom": "Aangepast",
    "filter.group": "Periode",
    from: "Van",
    to: "Tot",
    hours: "Uren",
    apply: "Toepassen",
    backToDefault: "Terug naar 7 dagen",
    driving: "Onderweg",
    "live.drivingSince": "Onderweg sinds {time}",
    "live.parked": "Geparkeerd",
    "live.updated": "Bijgewerkt {ago}",
    "live.parkedFor": "Al {time} geparkeerd",
    "live.updatedLower": "bijgewerkt {ago}",
    "live.follow": "Auto volgen",
    "live.following": "Auto wordt gevolgd",
    "live.show": "Auto tonen",
    "live.position": "Locatie van de auto",
    distance: "Afstand",
    trips: "Ritten",
    energy: "Energie",
    avgConsumption: "Gem. verbruik",
    newValue: "Nieuw",
    vsPrevDay: "Vergeleken met de vorige dag",
    vsPrevDays: "Vergeleken met de vorige {days} dagen",
    allHistory: "Volledige geschiedenis",
    hourRange: ", {from}:00 tot {to}:00 uur",
    today: "Vandaag",
    yesterday: "Gisteren",
    unknownPlace: "Onbekende locatie",
    emptyTitle: "Geen ritten in deze periode",
    emptyBody: "Probeer een langere periode.",
    "show.month": "Deze maand tonen",
    "show.year": "Dit jaar tonen",
    departure: "Vertrek",
    arrival: "Aankomst",
    duration: "Duur",
    consumption: "Verbruik",
    batteryUsed: "Accuverbruik",
    odometer: "Kilometerstand",
    cardDescription: "Rittenkaart met snelle periodefilters en statistieken vergeleken met de vorige periode",
  },
  nn: {
    title: "Køyrebok",
    "filter.today": "I dag",
    "filter.yesterday": "I går",
    "filter.7d": "7 dagar",
    "filter.month": "Denne månaden",
    "filter.lastMonth": "Førre månad",
    "filter.year": "I år",
    "filter.custom": "Eigendefinert",
    "filter.group": "Periode",
    from: "Frå",
    to: "Til",
    hours: "Timar",
    apply: "Bruk",
    backToDefault: "Tilbake til 7 dagar",
    driving: "Køyrer",
    "live.drivingSince": "Køyrer sidan {time}",
    "live.parked": "Parkert",
    "live.updated": "Oppdatert {ago}",
    "live.parkedFor": "Parkert i {time}",
    "live.updatedLower": "oppdatert {ago}",
    "live.follow": "Følg bilen",
    "live.following": "Følgjer bilen",
    "live.show": "Vis bilen",
    "live.position": "Kvar bilen er",
    distance: "Distanse",
    trips: "Turar",
    energy: "Energi",
    avgConsumption: "Snittforbruk",
    newValue: "Ny",
    vsPrevDay: "Samanlikna med dagen før",
    vsPrevDays: "Samanlikna med dei {days} føregåande dagane",
    allHistory: "Heile historikken",
    hourRange: ", kl. {from}:00–{to}:00",
    today: "I dag",
    yesterday: "I går",
    unknownPlace: "Ukjend stad",
    emptyTitle: "Ingen turar i denne perioden",
    emptyBody: "Prøv ein lengre periode.",
    "show.month": "Vis denne månaden",
    "show.year": "Vis i år",
    departure: "Avreise",
    arrival: "Framkomst",
    duration: "Varigheit",
    consumption: "Forbruk",
    batteryUsed: "Batteri brukt",
    odometer: "Kilometerstand",
    cardDescription: "Kart over turar med snøggfilter for periode og statistikk samanlikna med førre periode",
  },
  pl: {
    title: "Dziennik przejazdów",
    "filter.today": "Dziś",
    "filter.yesterday": "Wczoraj",
    "filter.7d": "7 dni",
    "filter.month": "Ten miesiąc",
    "filter.lastMonth": "Poprzedni miesiąc",
    "filter.year": "Ten rok",
    "filter.custom": "Własny",
    "filter.group": "Okres",
    from: "Od",
    to: "Do",
    hours: "Godziny",
    apply: "Zastosuj",
    backToDefault: "Wróć do 7 dni",
    driving: "W trasie",
    "live.drivingSince": "W trasie od {time}",
    "live.parked": "Zaparkowany",
    "live.updated": "Zaktualizowano {ago}",
    "live.parkedFor": "Zaparkowany od {time}",
    "live.updatedLower": "zaktualizowano {ago}",
    "live.follow": "Śledź samochód",
    "live.following": "Śledzenie samochodu",
    "live.show": "Pokaż samochód",
    "live.position": "Gdzie jest samochód",
    distance: "Dystans",
    trips: "Przejazdy",
    energy: "Energia",
    avgConsumption: "Śr. zużycie",
    newValue: "Nowe",
    vsPrevDay: "W porównaniu z poprzednim dniem",
    vsPrevDays: "W porównaniu z poprzednim okresem ({days} dni)",
    allHistory: "Cała historia",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Dziś",
    yesterday: "Wczoraj",
    unknownPlace: "Nieznana lokalizacja",
    emptyTitle: "Brak przejazdów w tym okresie",
    emptyBody: "Wybierz dłuższy okres.",
    "show.month": "Pokaż ten miesiąc",
    "show.year": "Pokaż ten rok",
    departure: "Start",
    arrival: "Cel",
    duration: "Czas trwania",
    consumption: "Zużycie",
    batteryUsed: "Zużyta bateria",
    odometer: "Przebieg",
    cardDescription: "Mapa przejazdów z szybkimi filtrami okresu i porównaniem z poprzednim okresem",
  },
  pt: {
    title: "Diário de viagens",
    "filter.today": "Hoje",
    "filter.yesterday": "Ontem",
    "filter.7d": "7 dias",
    "filter.month": "Este mês",
    "filter.lastMonth": "Mês passado",
    "filter.year": "Este ano",
    "filter.custom": "Personalizado",
    "filter.group": "Período",
    from: "De",
    to: "Até",
    hours: "Horas",
    apply: "Aplicar",
    backToDefault: "Voltar a 7 dias",
    driving: "A conduzir",
    "live.drivingSince": "A conduzir desde as {time}",
    "live.parked": "Estacionado",
    "live.updated": "Atualizado {ago}",
    "live.parkedFor": "Estacionado há {time}",
    "live.updatedLower": "atualizado {ago}",
    "live.follow": "Seguir o carro",
    "live.following": "A seguir o carro",
    "live.show": "Mostrar o carro",
    "live.position": "Onde está o carro",
    distance: "Distância",
    trips: "Viagens",
    energy: "Energia",
    avgConsumption: "Consumo médio",
    newValue: "Novo",
    vsPrevDay: "Em comparação com o dia anterior",
    vsPrevDays: "Em comparação com os {days} dias anteriores",
    allHistory: "Todo o histórico",
    hourRange: ", das {from}:00 às {to}:00",
    today: "Hoje",
    yesterday: "Ontem",
    unknownPlace: "Local desconhecido",
    emptyTitle: "Sem viagens neste período",
    emptyBody: "Experimente um período mais alargado.",
    "show.month": "Ver este mês",
    "show.year": "Ver este ano",
    departure: "Partida",
    arrival: "Chegada",
    duration: "Duração",
    consumption: "Consumo",
    batteryUsed: "Bateria usada",
    odometer: "Conta-quilómetros",
    cardDescription: "Mapa de viagens com filtros rápidos de período e estatísticas comparadas com o período anterior",
  },
  "pt-br": {
    title: "Diário de viagens",
    "filter.today": "Hoje",
    "filter.yesterday": "Ontem",
    "filter.7d": "7 dias",
    "filter.month": "Este mês",
    "filter.lastMonth": "Mês passado",
    "filter.year": "Este ano",
    "filter.custom": "Personalizado",
    "filter.group": "Período",
    from: "De",
    to: "Até",
    hours: "Horas",
    apply: "Aplicar",
    backToDefault: "Voltar para 7 dias",
    driving: "Em movimento",
    "live.drivingSince": "Em movimento desde as {time}",
    "live.parked": "Estacionado",
    "live.updated": "Atualizado {ago}",
    "live.parkedFor": "Estacionado há {time}",
    "live.updatedLower": "atualizado {ago}",
    "live.follow": "Seguir o carro",
    "live.following": "Seguindo o carro",
    "live.show": "Mostrar o carro",
    "live.position": "Onde está o carro",
    distance: "Distância",
    trips: "Viagens",
    energy: "Energia",
    avgConsumption: "Consumo médio",
    newValue: "Novo",
    vsPrevDay: "Comparado com o dia anterior",
    vsPrevDays: "Comparado com os {days} dias anteriores",
    allHistory: "Todo o histórico",
    hourRange: ", das {from}:00 às {to}:00",
    today: "Hoje",
    yesterday: "Ontem",
    unknownPlace: "Local desconhecido",
    emptyTitle: "Nenhuma viagem neste período",
    emptyBody: "Tente um período maior.",
    "show.month": "Ver este mês",
    "show.year": "Ver este ano",
    departure: "Partida",
    arrival: "Chegada",
    duration: "Duração",
    consumption: "Consumo",
    batteryUsed: "Bateria usada",
    odometer: "Hodômetro",
    cardDescription: "Mapa de viagens com filtros rápidos de período e estatísticas comparadas ao período anterior",
  },
  ro: {
    title: "Jurnal de călătorii",
    "filter.today": "Azi",
    "filter.yesterday": "Ieri",
    "filter.7d": "7 zile",
    "filter.month": "Luna aceasta",
    "filter.lastMonth": "Luna trecută",
    "filter.year": "Anul acesta",
    "filter.custom": "Personalizat",
    "filter.group": "Perioadă",
    from: "De la",
    to: "Până la",
    hours: "Ore",
    apply: "Aplică",
    backToDefault: "Înapoi la 7 zile",
    driving: "În deplasare",
    "live.drivingSince": "În deplasare de la {time}",
    "live.parked": "Parcată",
    "live.updated": "Actualizat {ago}",
    "live.parkedFor": "Parcată de {time}",
    "live.updatedLower": "actualizat {ago}",
    "live.follow": "Urmărește mașina",
    "live.following": "Se urmărește mașina",
    "live.show": "Arată mașina",
    "live.position": "Unde este mașina",
    distance: "Distanță",
    trips: "Călătorii",
    energy: "Energie",
    avgConsumption: "Consum mediu",
    newValue: "Nou",
    vsPrevDay: "Față de ziua anterioară",
    vsPrevDays: "Față de perioada anterioară (zile: {days})",
    allHistory: "Tot istoricul",
    hourRange: ", de la {from}:00 la {to}:00",
    today: "Azi",
    yesterday: "Ieri",
    unknownPlace: "Locație necunoscută",
    emptyTitle: "Nicio călătorie în această perioadă",
    emptyBody: "Încercați o perioadă mai lungă.",
    "show.month": "Arată luna aceasta",
    "show.year": "Arată anul acesta",
    departure: "Plecare",
    arrival: "Sosire",
    duration: "Durată",
    consumption: "Consum",
    batteryUsed: "Baterie consumată",
    odometer: "Kilometraj",
    cardDescription: "Hartă a călătoriilor cu filtre rapide de perioadă și comparație cu perioada anterioară",
  },
  ru: {
    title: "Журнал поездок",
    "filter.today": "Сегодня",
    "filter.yesterday": "Вчера",
    "filter.7d": "7 дней",
    "filter.month": "Этот месяц",
    "filter.lastMonth": "Прошлый месяц",
    "filter.year": "Этот год",
    "filter.custom": "Свой период",
    "filter.group": "Период",
    from: "С",
    to: "По",
    hours: "Часы",
    apply: "Применить",
    backToDefault: "Вернуться к 7 дням",
    driving: "В пути",
    "live.drivingSince": "В пути с {time}",
    "live.parked": "Припаркован",
    "live.updated": "Обновлено {ago}",
    "live.parkedFor": "Припаркован уже {time}",
    "live.updatedLower": "обновлено {ago}",
    "live.follow": "Следить за автомобилем",
    "live.following": "Слежение за автомобилем",
    "live.show": "Показать автомобиль",
    "live.position": "Местоположение автомобиля",
    distance: "Расстояние",
    trips: "Поездки",
    energy: "Энергия",
    avgConsumption: "Ср. расход",
    newValue: "Новое",
    vsPrevDay: "По сравнению с предыдущим днём",
    vsPrevDays: "По сравнению с предыдущим периодом ({days} дн.)",
    allHistory: "Вся история",
    hourRange: ", с {from}:00 до {to}:00",
    today: "Сегодня",
    yesterday: "Вчера",
    unknownPlace: "Неизвестное место",
    emptyTitle: "Нет поездок за этот период",
    emptyBody: "Попробуйте выбрать период подлиннее.",
    "show.month": "Показать этот месяц",
    "show.year": "Показать этот год",
    departure: "Отправление",
    arrival: "Прибытие",
    duration: "Длительность",
    consumption: "Расход",
    batteryUsed: "Израсходовано батареи",
    odometer: "Одометр",
    cardDescription: "Карта поездок с быстрыми фильтрами по периодам и сравнением с предыдущим периодом",
  },
  sk: {
    title: "Kniha jázd",
    "filter.today": "Dnes",
    "filter.yesterday": "Včera",
    "filter.7d": "7 dní",
    "filter.month": "Tento mesiac",
    "filter.lastMonth": "Minulý mesiac",
    "filter.year": "Tento rok",
    "filter.custom": "Vlastné",
    "filter.group": "Obdobie",
    from: "Od",
    to: "Do",
    hours: "Hodiny",
    apply: "Použiť",
    backToDefault: "Späť na 7 dní",
    driving: "Na ceste",
    "live.drivingSince": "Na ceste od {time}",
    "live.parked": "Zaparkované",
    "live.updated": "Aktualizované {ago}",
    "live.parkedFor": "Parkuje {time}",
    "live.updatedLower": "aktualizované {ago}",
    "live.follow": "Sledovať auto",
    "live.following": "Sledovanie auta",
    "live.show": "Zobraziť auto",
    "live.position": "Kde je auto",
    distance: "Vzdialenosť",
    trips: "Jazdy",
    energy: "Energia",
    avgConsumption: "Priem. spotreba",
    newValue: "Nové",
    vsPrevDay: "Oproti predchádzajúcemu dňu",
    vsPrevDays: "Oproti predchádzajúcemu obdobiu (počet dní: {days})",
    allHistory: "Celá história",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Dnes",
    yesterday: "Včera",
    unknownPlace: "Neznáme miesto",
    emptyTitle: "V tomto období žiadne jazdy",
    emptyBody: "Skúste dlhšie obdobie.",
    "show.month": "Zobraziť tento mesiac",
    "show.year": "Zobraziť tento rok",
    departure: "Odjazd",
    arrival: "Príjazd",
    duration: "Trvanie",
    consumption: "Spotreba",
    batteryUsed: "Spotrebovaná batéria",
    odometer: "Stav tachometra",
    cardDescription: "Mapa jázd s rýchlymi filtrami obdobia a porovnaním s predchádzajúcim obdobím",
  },
  sl: {
    title: "Dnevnik voženj",
    "filter.today": "Danes",
    "filter.yesterday": "Včeraj",
    "filter.7d": "7 dni",
    "filter.month": "Ta mesec",
    "filter.lastMonth": "Prejšnji mesec",
    "filter.year": "To leto",
    "filter.custom": "Po meri",
    "filter.group": "Obdobje",
    from: "Od",
    to: "Do",
    hours: "Ure",
    apply: "Uporabi",
    backToDefault: "Nazaj na 7 dni",
    driving: "Na poti",
    "live.drivingSince": "Na poti od {time}",
    "live.parked": "Parkiran",
    "live.updated": "Posodobljeno {ago}",
    "live.parkedFor": "Parkiran že {time}",
    "live.updatedLower": "posodobljeno {ago}",
    "live.follow": "Sledi avtu",
    "live.following": "Sledenje avtu",
    "live.show": "Prikaži avto",
    "live.position": "Kje je avto",
    distance: "Razdalja",
    trips: "Vožnje",
    energy: "Energija",
    avgConsumption: "Povpr. poraba",
    newValue: "Novo",
    vsPrevDay: "V primerjavi s prejšnjim dnem",
    vsPrevDays: "V primerjavi s prejšnjim obdobjem (število dni: {days})",
    allHistory: "Vsa zgodovina",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Danes",
    yesterday: "Včeraj",
    unknownPlace: "Neznana lokacija",
    emptyTitle: "V tem obdobju ni voženj",
    emptyBody: "Poskusite daljše obdobje.",
    "show.month": "Prikaži ta mesec",
    "show.year": "Prikaži to leto",
    departure: "Odhod",
    arrival: "Prihod",
    duration: "Trajanje",
    consumption: "Poraba",
    batteryUsed: "Porabljena baterija",
    odometer: "Števec kilometrov",
    cardDescription: "Zemljevid voženj s hitrimi filtri obdobja in primerjavo s prejšnjim obdobjem",
  },
  sr: {
    title: "Дневник вожњи",
    "filter.today": "Данас",
    "filter.yesterday": "Јуче",
    "filter.7d": "7 дана",
    "filter.month": "Овај месец",
    "filter.lastMonth": "Прошли месец",
    "filter.year": "Ова година",
    "filter.custom": "Прилагођено",
    "filter.group": "Период",
    from: "Од",
    to: "До",
    hours: "Сати",
    apply: "Примени",
    backToDefault: "Назад на 7 дана",
    driving: "У вожњи",
    "live.drivingSince": "У вожњи од {time}",
    "live.parked": "Паркиран",
    "live.updated": "Ажурирано {ago}",
    "live.parkedFor": "Паркиран већ {time}",
    "live.updatedLower": "ажурирано {ago}",
    "live.follow": "Прати аутомобил",
    "live.following": "Праћење аутомобила",
    "live.show": "Прикажи аутомобил",
    "live.position": "Где је аутомобил",
    distance: "Удаљеност",
    trips: "Вожње",
    energy: "Енергија",
    avgConsumption: "Просечна потрошња",
    newValue: "Ново",
    vsPrevDay: "У поређењу са претходним даном",
    vsPrevDays: "У поређењу са претходним периодом (број дана: {days})",
    allHistory: "Цела историја",
    hourRange: ", од {from}:00 до {to}:00",
    today: "Данас",
    yesterday: "Јуче",
    unknownPlace: "Непозната локација",
    emptyTitle: "Нема вожњи у овом периоду",
    emptyBody: "Покушајте са дужим периодом.",
    "show.month": "Прикажи овај месец",
    "show.year": "Прикажи ову годину",
    departure: "Полазак",
    arrival: "Долазак",
    duration: "Трајање",
    consumption: "Потрошња",
    batteryUsed: "Потрошена батерија",
    odometer: "Километража",
    cardDescription: "Мапа вожњи са брзим филтерима периода и поређењем са претходним периодом",
  },
  "sr-latn": {
    title: "Dnevnik vožnji",
    "filter.today": "Danas",
    "filter.yesterday": "Juče",
    "filter.7d": "7 dana",
    "filter.month": "Ovaj mesec",
    "filter.lastMonth": "Prošli mesec",
    "filter.year": "Ova godina",
    "filter.custom": "Prilagođeno",
    "filter.group": "Period",
    from: "Od",
    to: "Do",
    hours: "Sati",
    apply: "Primeni",
    backToDefault: "Nazad na 7 dana",
    driving: "U vožnji",
    "live.drivingSince": "U vožnji od {time}",
    "live.parked": "Parkiran",
    "live.updated": "Ažurirano {ago}",
    "live.parkedFor": "Parkiran već {time}",
    "live.updatedLower": "ažurirano {ago}",
    "live.follow": "Prati automobil",
    "live.following": "Praćenje automobila",
    "live.show": "Prikaži automobil",
    "live.position": "Gde je automobil",
    distance: "Udaljenost",
    trips: "Vožnje",
    energy: "Energija",
    avgConsumption: "Prosečna potrošnja",
    newValue: "Novo",
    vsPrevDay: "U poređenju sa prethodnim danom",
    vsPrevDays: "U poređenju sa prethodnim periodom (broj dana: {days})",
    allHistory: "Cela istorija",
    hourRange: ", od {from}:00 do {to}:00",
    today: "Danas",
    yesterday: "Juče",
    unknownPlace: "Nepoznata lokacija",
    emptyTitle: "Nema vožnji u ovom periodu",
    emptyBody: "Pokušajte sa dužim periodom.",
    "show.month": "Prikaži ovaj mesec",
    "show.year": "Prikaži ovu godinu",
    departure: "Polazak",
    arrival: "Dolazak",
    duration: "Trajanje",
    consumption: "Potrošnja",
    batteryUsed: "Potrošena baterija",
    odometer: "Kilometraža",
    cardDescription: "Mapa vožnji sa brzim filterima perioda i poređenjem sa prethodnim periodom",
  },
  sv: {
    title: "Körjournal",
    "filter.today": "Idag",
    "filter.yesterday": "Igår",
    "filter.7d": "7 dagar",
    "filter.month": "Denna månad",
    "filter.lastMonth": "Förra månaden",
    "filter.year": "I år",
    "filter.custom": "Anpassat",
    "filter.group": "Period",
    from: "Från",
    to: "Till",
    hours: "Timmar",
    apply: "Tillämpa",
    backToDefault: "Tillbaka till 7 dagar",
    driving: "Kör",
    "live.drivingSince": "Kör sedan {time}",
    "live.parked": "Parkerad",
    "live.updated": "Uppdaterad {ago}",
    "live.parkedFor": "Parkerad i {time}",
    "live.updatedLower": "uppdaterad {ago}",
    "live.follow": "Följ bilen",
    "live.following": "Följer bilen",
    "live.show": "Visa bilen",
    "live.position": "Var bilen är",
    distance: "Sträcka",
    trips: "Resor",
    energy: "Energi",
    avgConsumption: "Snittförbrukning",
    newValue: "Ny",
    vsPrevDay: "Jämfört med föregående dag",
    vsPrevDays: "Jämfört med föregående {days} dagar",
    allHistory: "Hela historiken",
    hourRange: ", kl. {from}:00–{to}:00",
    today: "Idag",
    yesterday: "Igår",
    unknownPlace: "Okänd plats",
    emptyTitle: "Inga resor under perioden",
    emptyBody: "Prova en längre period.",
    "show.month": "Visa denna månad",
    "show.year": "Visa i år",
    departure: "Avfärd",
    arrival: "Ankomst",
    duration: "Restid",
    consumption: "Förbrukning",
    batteryUsed: "Förbrukat batteri",
    odometer: "Mätarställning",
    cardDescription: "Karta över resor med snabbfilter för period och statistik jämförd med föregående period",
  },
  ta: {
    title: "பயணப் பதிவேடு",
    "filter.today": "இன்று",
    "filter.yesterday": "நேற்று",
    "filter.7d": "7 நாட்கள்",
    "filter.month": "இந்த மாதம்",
    "filter.lastMonth": "கடந்த மாதம்",
    "filter.year": "இந்த ஆண்டு",
    "filter.custom": "தனிப்பயன்",
    "filter.group": "காலம்",
    from: "தொடக்கம்",
    to: "முடிவு",
    hours: "மணிநேரம்",
    apply: "பயன்படுத்து",
    backToDefault: "7 நாட்களுக்குத் திரும்பு",
    driving: "பயணத்தில்",
    "live.drivingSince": "{time} முதல் பயணத்தில்",
    "live.parked": "நிறுத்தப்பட்டுள்ளது",
    "live.updated": "{ago} புதுப்பிக்கப்பட்டது",
    "live.parkedFor": "நிறுத்தி {time} ஆகிறது",
    "live.updatedLower": "{ago} புதுப்பிக்கப்பட்டது",
    "live.follow": "காரைப் பின்தொடர்",
    "live.following": "காரைப் பின்தொடர்கிறது",
    "live.show": "காரைக் காட்டு",
    "live.position": "கார் எங்கே உள்ளது",
    distance: "தூரம்",
    trips: "பயணங்கள்",
    energy: "ஆற்றல்",
    avgConsumption: "சராசரி நுகர்வு",
    newValue: "புதியது",
    vsPrevDay: "முந்தைய நாளுடன் ஒப்பிடும்போது",
    vsPrevDays: "முந்தைய {days} நாட்களுடன் ஒப்பிடும்போது",
    allHistory: "முழு வரலாறு",
    hourRange: ", {from}:00 முதல் {to}:00 வரை",
    today: "இன்று",
    yesterday: "நேற்று",
    unknownPlace: "தெரியாத இடம்",
    emptyTitle: "இந்தக் காலத்தில் பயணங்கள் இல்லை",
    emptyBody: "நீண்ட காலத்தை முயலவும்.",
    "show.month": "இந்த மாதத்தைக் காட்டு",
    "show.year": "இந்த ஆண்டைக் காட்டு",
    departure: "புறப்பாடு",
    arrival: "வருகை",
    duration: "கால அளவு",
    consumption: "நுகர்வு",
    batteryUsed: "பயன்படுத்திய பேட்டரி",
    odometer: "ஓடோமீட்டர்",
    cardDescription: "விரைவு கால வடிகட்டிகள் மற்றும் முந்தைய காலத்துடன் ஒப்பீட்டுப் புள்ளிவிவரங்களுடன் பயண வரைபடம்",
  },
  te: {
    title: "ప్రయాణాల లాగ్‌బుక్",
    "filter.today": "ఈరోజు",
    "filter.yesterday": "నిన్న",
    "filter.7d": "7 రోజులు",
    "filter.month": "ఈ నెల",
    "filter.lastMonth": "గత నెల",
    "filter.year": "ఈ సంవత్సరం",
    "filter.custom": "అనుకూలం",
    "filter.group": "కాలం",
    from: "నుండి",
    to: "వరకు",
    hours: "గంటలు",
    apply: "వర్తింపజేయి",
    backToDefault: "7 రోజులకు తిరిగి వెళ్ళు",
    driving: "ప్రయాణంలో",
    "live.drivingSince": "{time} నుండి ప్రయాణంలో",
    "live.parked": "పార్క్ చేయబడింది",
    "live.updated": "{ago} అప్‌డేట్ అయింది",
    "live.parkedFor": "పార్క్ చేసి {time} అయింది",
    "live.updatedLower": "{ago} అప్‌డేట్ అయింది",
    "live.follow": "కారును అనుసరించు",
    "live.following": "కారును అనుసరిస్తోంది",
    "live.show": "కారును చూపించు",
    "live.position": "కారు ఎక్కడ ఉంది",
    distance: "దూరం",
    trips: "ప్రయాణాలు",
    energy: "శక్తి",
    avgConsumption: "సగటు వినియోగం",
    newValue: "కొత్తది",
    vsPrevDay: "మునుపటి రోజుతో పోలిస్తే",
    vsPrevDays: "మునుపటి {days} రోజులతో పోలిస్తే",
    allHistory: "మొత్తం చరిత్ర",
    hourRange: ", {from}:00 నుండి {to}:00 వరకు",
    today: "ఈరోజు",
    yesterday: "నిన్న",
    unknownPlace: "తెలియని ప్రదేశం",
    emptyTitle: "ఈ కాలంలో ప్రయాణాలు లేవు",
    emptyBody: "ఎక్కువ కాలాన్ని ప్రయత్నించండి.",
    "show.month": "ఈ నెల చూపించు",
    "show.year": "ఈ సంవత్సరం చూపించు",
    departure: "ప్రారంభం",
    arrival: "గమ్యం",
    duration: "వ్యవధి",
    consumption: "వినియోగం",
    batteryUsed: "వాడిన బ్యాటరీ",
    odometer: "ఓడోమీటర్",
    cardDescription: "త్వరిత కాల ఫిల్టర్‌లు, మునుపటి కాలంతో పోల్చిన గణాంకాలతో ప్రయాణాల మ్యాప్",
  },
  th: {
    title: "บันทึกการเดินทาง",
    "filter.today": "วันนี้",
    "filter.yesterday": "เมื่อวาน",
    "filter.7d": "7 วัน",
    "filter.month": "เดือนนี้",
    "filter.lastMonth": "เดือนที่แล้ว",
    "filter.year": "ปีนี้",
    "filter.custom": "กำหนดเอง",
    "filter.group": "ช่วงเวลา",
    from: "ตั้งแต่",
    to: "ถึง",
    hours: "ชั่วโมง",
    apply: "นำไปใช้",
    backToDefault: "กลับไปที่ 7 วัน",
    driving: "กำลังขับ",
    "live.drivingSince": "กำลังขับตั้งแต่ {time}",
    "live.parked": "จอดอยู่",
    "live.updated": "อัปเดตเมื่อ {ago}",
    "live.parkedFor": "จอดมาแล้ว {time}",
    "live.updatedLower": "อัปเดตเมื่อ {ago}",
    "live.follow": "ติดตามรถ",
    "live.following": "กำลังติดตามรถ",
    "live.show": "แสดงรถ",
    "live.position": "ตำแหน่งรถ",
    distance: "ระยะทาง",
    trips: "การเดินทาง",
    energy: "พลังงาน",
    avgConsumption: "อัตราสิ้นเปลืองเฉลี่ย",
    newValue: "ใหม่",
    vsPrevDay: "เทียบกับวันก่อนหน้า",
    vsPrevDays: "เทียบกับ {days} วันก่อนหน้า",
    allHistory: "ประวัติทั้งหมด",
    hourRange: " เวลา {from}:00 ถึง {to}:00",
    today: "วันนี้",
    yesterday: "เมื่อวาน",
    unknownPlace: "ไม่ทราบตำแหน่ง",
    emptyTitle: "ไม่มีการเดินทางในช่วงนี้",
    emptyBody: "ลองเลือกช่วงเวลาที่กว้างขึ้น",
    "show.month": "แสดงเดือนนี้",
    "show.year": "แสดงปีนี้",
    departure: "ต้นทาง",
    arrival: "ปลายทาง",
    duration: "ระยะเวลา",
    consumption: "อัตราสิ้นเปลือง",
    batteryUsed: "แบตเตอรี่ที่ใช้",
    odometer: "เลขไมล์",
    cardDescription: "แผนที่การเดินทางพร้อมตัวกรองช่วงเวลาแบบด่วนและสถิติเทียบกับช่วงก่อนหน้า",
  },
  tr: {
    title: "Yolculuk günlüğü",
    "filter.today": "Bugün",
    "filter.yesterday": "Dün",
    "filter.7d": "7 gün",
    "filter.month": "Bu ay",
    "filter.lastMonth": "Geçen ay",
    "filter.year": "Bu yıl",
    "filter.custom": "Özel",
    "filter.group": "Dönem",
    from: "Başlangıç",
    to: "Bitiş",
    hours: "Saatler",
    apply: "Uygula",
    backToDefault: "7 güne dön",
    driving: "Yolda",
    "live.drivingSince": "Saat {time} itibarıyla yolda",
    "live.parked": "Park halinde",
    "live.updated": "{ago} güncellendi",
    "live.parkedFor": "{time} süredir park halinde",
    "live.updatedLower": "{ago} güncellendi",
    "live.follow": "Aracı takip et",
    "live.following": "Araç takip ediliyor",
    "live.show": "Aracı göster",
    "live.position": "Aracın konumu",
    distance: "Mesafe",
    trips: "Yolculuklar",
    energy: "Enerji",
    avgConsumption: "Ort. tüketim",
    newValue: "Yeni",
    vsPrevDay: "Önceki güne göre",
    vsPrevDays: "Önceki {days} güne göre",
    allHistory: "Tüm geçmiş",
    hourRange: ", {from}:00 - {to}:00",
    today: "Bugün",
    yesterday: "Dün",
    unknownPlace: "Bilinmeyen konum",
    emptyTitle: "Bu dönemde yolculuk yok",
    emptyBody: "Daha geniş bir dönem deneyin.",
    "show.month": "Bu ayı göster",
    "show.year": "Bu yılı göster",
    departure: "Kalkış",
    arrival: "Varış",
    duration: "Süre",
    consumption: "Tüketim",
    batteryUsed: "Kullanılan batarya",
    odometer: "Kilometre sayacı",
    cardDescription: "Hızlı dönem filtreleri ve önceki dönemle karşılaştırmalı istatistikler içeren yolculuk haritası",
  },
  uk: {
    title: "Журнал поїздок",
    "filter.today": "Сьогодні",
    "filter.yesterday": "Учора",
    "filter.7d": "7 днів",
    "filter.month": "Цей місяць",
    "filter.lastMonth": "Минулий місяць",
    "filter.year": "Цей рік",
    "filter.custom": "Свій період",
    "filter.group": "Період",
    from: "Від",
    to: "До",
    hours: "Години",
    apply: "Застосувати",
    backToDefault: "Повернутися до 7 днів",
    driving: "У дорозі",
    "live.drivingSince": "У дорозі з {time}",
    "live.parked": "Припарковано",
    "live.updated": "Оновлено {ago}",
    "live.parkedFor": "Припарковано вже {time}",
    "live.updatedLower": "оновлено {ago}",
    "live.follow": "Стежити за автомобілем",
    "live.following": "Стеження за автомобілем",
    "live.show": "Показати автомобіль",
    "live.position": "Місцезнаходження автомобіля",
    distance: "Відстань",
    trips: "Поїздки",
    energy: "Енергія",
    avgConsumption: "Сер. витрата",
    newValue: "Нове",
    vsPrevDay: "Порівняно з попереднім днем",
    vsPrevDays: "Порівняно з попереднім періодом ({days} дн.)",
    allHistory: "Уся історія",
    hourRange: ", з {from}:00 до {to}:00",
    today: "Сьогодні",
    yesterday: "Учора",
    unknownPlace: "Невідоме місце",
    emptyTitle: "Немає поїздок за цей період",
    emptyBody: "Спробуйте довший період.",
    "show.month": "Показати цей місяць",
    "show.year": "Показати цей рік",
    departure: "Відправлення",
    arrival: "Прибуття",
    duration: "Тривалість",
    consumption: "Витрата",
    batteryUsed: "Використано батареї",
    odometer: "Одометр",
    cardDescription: "Карта поїздок зі швидкими фільтрами за періодами та порівнянням із попереднім періодом",
  },
  ur: {
    title: "سفروں کا لاگ",
    "filter.today": "آج",
    "filter.yesterday": "گزشتہ کل",
    "filter.7d": "7 دن",
    "filter.month": "اس ماہ",
    "filter.lastMonth": "پچھلا ماہ",
    "filter.year": "اس سال",
    "filter.custom": "حسب ضرورت",
    "filter.group": "مدت",
    from: "سے",
    to: "تک",
    hours: "گھنٹے",
    apply: "لاگو کریں",
    backToDefault: "7 دن پر واپس جائیں",
    driving: "چل رہی ہے",
    "live.drivingSince": "{time} سے چل رہی ہے",
    "live.parked": "پارک شدہ",
    "live.updated": "{ago} اپ ڈیٹ ہوا",
    "live.parkedFor": "{time} سے پارک ہے",
    "live.updatedLower": "{ago} اپ ڈیٹ ہوا",
    "live.follow": "گاڑی کو فالو کریں",
    "live.following": "گاڑی کو فالو کیا جا رہا ہے",
    "live.show": "گاڑی دکھائیں",
    "live.position": "گاڑی کا مقام",
    distance: "فاصلہ",
    trips: "سفر",
    energy: "توانائی",
    avgConsumption: "اوسط کھپت",
    newValue: "نیا",
    vsPrevDay: "پچھلے دن کے مقابلے میں",
    vsPrevDays: "پچھلے {days} دنوں کے مقابلے میں",
    allHistory: "تمام ریکارڈ",
    hourRange: "، {from}:00 سے {to}:00 تک",
    today: "آج",
    yesterday: "گزشتہ کل",
    unknownPlace: "نامعلوم مقام",
    emptyTitle: "اس مدت میں کوئی سفر نہیں",
    emptyBody: "زیادہ لمبی مدت آزمائیں۔",
    "show.month": "یہ مہینہ دکھائیں",
    "show.year": "یہ سال دکھائیں",
    departure: "روانگی",
    arrival: "آمد",
    duration: "دورانیہ",
    consumption: "کھپت",
    batteryUsed: "استعمال شدہ بیٹری",
    odometer: "اوڈومیٹر",
    cardDescription: "سفروں کا نقشہ، مدت کے فوری فلٹرز اور پچھلی مدت سے موازنہ کے اعداد و شمار کے ساتھ",
  },
  vi: {
    title: "Nhật ký hành trình",
    "filter.today": "Hôm nay",
    "filter.yesterday": "Hôm qua",
    "filter.7d": "7 ngày",
    "filter.month": "Tháng này",
    "filter.lastMonth": "Tháng trước",
    "filter.year": "Năm nay",
    "filter.custom": "Tùy chỉnh",
    "filter.group": "Khoảng thời gian",
    from: "Từ",
    to: "Đến",
    hours: "Giờ",
    apply: "Áp dụng",
    backToDefault: "Quay lại 7 ngày",
    driving: "Đang di chuyển",
    "live.drivingSince": "Đang di chuyển từ {time}",
    "live.parked": "Đang đỗ",
    "live.updated": "Cập nhật {ago}",
    "live.parkedFor": "Đã đỗ {time}",
    "live.updatedLower": "cập nhật {ago}",
    "live.follow": "Theo dõi xe",
    "live.following": "Đang theo dõi xe",
    "live.show": "Hiện xe",
    "live.position": "Vị trí xe",
    distance: "Quãng đường",
    trips: "Chuyến đi",
    energy: "Năng lượng",
    avgConsumption: "Tiêu thụ trung bình",
    newValue: "Mới",
    vsPrevDay: "So với ngày trước đó",
    vsPrevDays: "So với {days} ngày trước đó",
    allHistory: "Toàn bộ lịch sử",
    hourRange: ", từ {from}:00 đến {to}:00",
    today: "Hôm nay",
    yesterday: "Hôm qua",
    unknownPlace: "Vị trí không xác định",
    emptyTitle: "Không có chuyến đi nào trong khoảng này",
    emptyBody: "Hãy thử khoảng thời gian dài hơn.",
    "show.month": "Xem tháng này",
    "show.year": "Xem năm nay",
    departure: "Điểm đi",
    arrival: "Điểm đến",
    duration: "Thời gian",
    consumption: "Mức tiêu thụ",
    batteryUsed: "Pin đã dùng",
    odometer: "Công-tơ-mét",
    cardDescription: "Bản đồ chuyến đi với bộ lọc nhanh theo khoảng thời gian và thống kê so với kỳ trước",
  },
  zh: {
    title: "行程日志",
    "filter.today": "今天",
    "filter.yesterday": "昨天",
    "filter.7d": "7 天",
    "filter.month": "本月",
    "filter.lastMonth": "上月",
    "filter.year": "今年",
    "filter.custom": "自定义",
    "filter.group": "时段",
    from: "开始",
    to: "结束",
    hours: "小时",
    apply: "应用",
    backToDefault: "返回 7 天",
    driving: "行驶中",
    "live.drivingSince": "{time} 起行驶中",
    "live.parked": "已停车",
    "live.updated": "{ago}更新",
    "live.parkedFor": "已停车 {time}",
    "live.updatedLower": "{ago}更新",
    "live.follow": "跟随车辆",
    "live.following": "正在跟随车辆",
    "live.show": "显示车辆",
    "live.position": "车辆位置",
    distance: "距离",
    trips: "行程",
    energy: "耗电量",
    avgConsumption: "平均电耗",
    newValue: "新增",
    vsPrevDay: "与前一天相比",
    vsPrevDays: "与前 {days} 天相比",
    allHistory: "全部历史",
    hourRange: "，{from}:00 至 {to}:00",
    today: "今天",
    yesterday: "昨天",
    unknownPlace: "未知位置",
    emptyTitle: "此时段没有行程",
    emptyBody: "试试更长的时段。",
    "show.month": "查看本月",
    "show.year": "查看今年",
    departure: "出发",
    arrival: "到达",
    duration: "时长",
    consumption: "电耗",
    batteryUsed: "已用电量",
    odometer: "总里程",
    cardDescription: "行程地图，带快速时段筛选和环比统计",
  },
  "zh-hant": {
    title: "行程紀錄",
    "filter.today": "今天",
    "filter.yesterday": "昨天",
    "filter.7d": "7 天",
    "filter.month": "本月",
    "filter.lastMonth": "上個月",
    "filter.year": "今年",
    "filter.custom": "自訂",
    "filter.group": "期間",
    from: "開始",
    to: "結束",
    hours: "小時",
    apply: "套用",
    backToDefault: "回到 7 天",
    driving: "行駛中",
    "live.drivingSince": "{time} 起行駛中",
    "live.parked": "已停車",
    "live.updated": "{ago}更新",
    "live.parkedFor": "已停車 {time}",
    "live.updatedLower": "{ago}更新",
    "live.follow": "跟隨車輛",
    "live.following": "正在跟隨車輛",
    "live.show": "顯示車輛",
    "live.position": "車輛位置",
    distance: "距離",
    trips: "行程",
    energy: "耗電量",
    avgConsumption: "平均電耗",
    newValue: "新增",
    vsPrevDay: "與前一天相比",
    vsPrevDays: "與前 {days} 天相比",
    allHistory: "所有紀錄",
    hourRange: "，{from}:00 至 {to}:00",
    today: "今天",
    yesterday: "昨天",
    unknownPlace: "未知地點",
    emptyTitle: "此期間沒有行程",
    emptyBody: "試試更長的期間。",
    "show.month": "顯示本月",
    "show.year": "顯示今年",
    departure: "出發",
    arrival: "抵達",
    duration: "行駛時間",
    consumption: "電耗",
    batteryUsed: "已用電量",
    odometer: "總里程",
    cardDescription: "行程地圖，提供快速期間篩選與前期比較統計",
  },
};

// Tags that share another's table: Traditional Chinese by region, and
// Swiss German.
const LANGUAGE_ALIASES = { "zh-tw": "zh-hant", "zh-hk": "zh-hant", "zh-mo": "zh-hant", gsw: "de", no: "nb" };

// Set from hass.locale on every hass update (see _applyLocale). Module
// level because the formatting helpers below are plain functions; every
// card on a dashboard shares the same user and so the same language.
let _locale = "en";
let _strings = STRINGS.en;
_setLanguage(document.documentElement.lang || navigator.language);
let _hour12; // undefined → whatever the locale uses

function _t(key, vars = {}) {
  const s = _strings[key] ?? STRINGS.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

function _setLanguage(lang) {
  // The texts by the tag as asked: the whole tag first (pt-BR, zh-Hant),
  // then the language alone.
  const tag = String(lang || "en").toLowerCase(), base = tag.split("-")[0];
  const key = [LANGUAGE_ALIASES[tag] || tag, LANGUAGE_ALIASES[base] || base].find(k => STRINGS[k]) || "en";
  _strings = STRINGS[key];
  // Dates and numbers by what the browser knows: an unknown tag would make
  // every toLocaleString() call throw, and a browser without Swiss German
  // still knows German.
  const supported = t => { try { return Intl.DateTimeFormat.supportedLocalesOf(t)[0]; } catch { return undefined; } };
  _locale = supported(lang || "en") || supported(key) || "en";
}

// HA's own profile settings: language, plus the 12/24 h choice, which
// can differ from what the language would default to.
function _applyLocale(hass) {
  _setLanguage(hass?.locale?.language || hass?.language || navigator.language);
  const tf = hass?.locale?.time_format;
  _hour12 = tf === "12" ? true : tf === "24" ? false : undefined;
}

const QUICK_FILTERS = ["today", "yesterday", "7d", "month", "lastMonth", "year"];
function _quickLabel(key) { return _t(`filter.${key}`); }
const DEFAULT_QUICK_FILTER = "7d";

// One promise per URL, so a second card on the same dashboard waits for
// the same load instead of resolving before the script has run.
const _scriptLoads = new Map();
function _loadScript(src) {
  if (!_scriptLoads.has(src)) {
    _scriptLoads.set(src, new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    }));
  }
  return _scriptLoads.get(src);
}

// @font-face has to live in the document: fonts declared inside a shadow
// root are ignored. Cosmetic only — the theme font is the fallback.
function _loadBrandFonts() {
  if (document.getElementById("mercedes-trips-fonts")) return;
  const style = document.createElement("style");
  style.id = "mercedes-trips-fonts";
  style.textContent = BRAND_FONT_FACES;
  document.head.appendChild(style);
}

function _formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString(_locale, { day: "2-digit", month: "2-digit", year: "numeric" });
}
function _formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString(_locale, { hour: "2-digit", minute: "2-digit", hour12: _hour12 });
}
function _formatDuration(start, end) {
  if (!start || !end) return "—";
  const m = Math.round((new Date(end) - new Date(start)) / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m/60)}h ${m%60}min`;
}
function _fmtNum(v, decimals = 1) {
  if (v == null || Number.isNaN(v)) return "—";
  return v.toLocaleString(_locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
// Distances: whole km stay whole ("3 km", "319 km"), only real fractions
// get a decimal ("35.2 km") — no "3.0" noise in every row.
function _fmtKm(v) {
  if (v == null || Number.isNaN(v)) return "—";
  return v.toLocaleString(_locale, { maximumFractionDigits: 1 });
}
function _esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// Addresses are stored as "road, [number,] [suburb,] town" (see the
// coordinator's reverse geocoding). The list only has room for the street;
// the town is kept separately so it can be shown when it isn't the usual one.
function _splitAddress(addr) {
  const parts = (addr || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!parts.length) return { street: _t("unknownPlace"), town: "" };
  let street = parts[0];
  if (parts[1] && /^\d+\s*[a-zA-Z]?$/.test(parts[1])) street += ` ${parts[1]}`;
  return { street, town: parts.length > 1 ? parts[parts.length - 1] : "" };
}
function _capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function _dayLabel(dayISO) {
  const now = new Date();
  const d = new Date(`${dayISO}T00:00:00`);
  const date = d.toLocaleDateString(_locale, {
    day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
  if (dayISO === _isoDate(now)) return `${_t("today")}, ${date}`;
  if (dayISO === _isoDate(_addDays(now, -1))) return `${_t("yesterday")}, ${date}`;
  return `${_capitalize(d.toLocaleDateString(_locale, { weekday: "long" }))}, ${date}`;
}
function _formatRange(startISO, endISO) {
  const s = new Date(`${startISO}T00:00:00`);
  const e = new Date(`${endISO}T00:00:00`);
  const thisYear = new Date().getFullYear();
  const fmt = (d, withYear) => d.toLocaleDateString(_locale, {
    day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}),
  });
  if (startISO === endISO) return fmt(s, s.getFullYear() !== thisYear);
  const crossYear = s.getFullYear() !== e.getFullYear();
  return `${fmt(s, crossYear)} – ${fmt(e, crossYear || e.getFullYear() !== thisYear)}`;
}
// "3 s ago", "hace 2 min": how old the car's last report is.
function _ago(ms) {
  const sec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  const [v, unit] = sec < 60 ? [sec, "second"] : sec < 3600 ? [Math.floor(sec / 60), "minute"]
    : sec < 86400 ? [Math.floor(sec / 3600), "hour"] : [Math.floor(sec / 86400), "day"];
  return new Intl.RelativeTimeFormat(_locale, { numeric: "auto", style: "short" }).format(-v, unit);
}
// How long the car has been parked: "25 min", "3 h 20 min", "2 d 4 h",
// with the units of the user's language.
function _duration(ms) {
  const u = (v, unit) => new Intl.NumberFormat(_locale, { style: "unit", unit, unitDisplay: "short" }).format(v);
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return u(min, "minute");
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return m ? `${u(h, "hour")} ${u(m, "minute")}` : u(h, "hour");
  const d = Math.floor(h / 24), rh = h % 24;
  return rh ? `${u(d, "day")} ${u(rh, "hour")}` : u(d, "day");
}
function _distKm([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function _bearing([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  return Math.atan2((lon2 - lon1) * Math.cos(lat1 * rad), lat2 - lat1) / rad;
}
function _reducedMotion() {
  return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}
function _pad2(n) { return String(n).padStart(2, "0"); }
function _isoDate(d) { return `${d.getFullYear()}-${_pad2(d.getMonth() + 1)}-${_pad2(d.getDate())}`; }
function _addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }

function _quickRange(key) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (key) {
    case "today":     return { start: today, end: today };
    case "yesterday": { const y = _addDays(today, -1); return { start: y, end: y }; }
    case "7d":        return { start: _addDays(today, -6), end: today };
    case "month":     return { start: new Date(today.getFullYear(), today.getMonth(), 1), end: today };
    case "lastMonth": {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { start, end };
    }
    case "year":      return { start: new Date(today.getFullYear(), 0, 1), end: today };
    default:          return null;
  }
}

// Same-length window immediately preceding [startISO, endISO] — used for
// the "vs. previous period" delta on any range, including custom ones.
function _previousRange(startISO, endISO) {
  const start = new Date(`${startISO}T00:00:00`);
  const end = new Date(`${endISO}T00:00:00`);
  const days = Math.round((end - start) / 86400000) + 1;
  const prevEnd = _addDays(start, -1);
  const prevStart = _addDays(prevEnd, -(days - 1));
  return { start: prevStart, end: prevEnd };
}

class MercedesTripsCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._trips = [];
    this._activeTrip = null;
    this._prevTotals = null;
    this._map = null;
    this._mapLayers = [];
    this._selectedTrip = null;
    this._quickFilter = DEFAULT_QUICK_FILTER;
    this._filters = { startDate: "", endDate: "", hourStart: 0, hourEnd: 23 };
    this._rendered = false;
    this._fetchSeq = 0;
    // Live position: which entities to watch (from the trips API), the
    // states last drawn, and whether the map keeps the car in view.
    this._live = null;
    this._liveSeen = [];
    this._follow = true;
  }

  setConfig(config) {
    this._config = config || {};
  }

  set hass(hass) {
    this._hass = hass;
    _applyLocale(hass);
    if (!this._rendered) {
      this._rendered = true;
      this._init();
    }
    this._applyTheme();
    this._updateLive();
  }

  // Cheap enough to run on every hass update: follows HA's light/dark
  // switch live without a re-render.
  _applyTheme() {
    const card = this.shadowRoot.querySelector(".card");
    if (card) card.classList.toggle("dark", !!this._hass?.themes?.darkMode);
  }

  async _init() {
    // Build DOM first (Leaflet CSS loads inside shadow root via <link>)
    this._buildDOM();
    // Default to "este mes" so the card opens scoped, not dumping the
    // whole history — quick filters exist precisely to avoid that.
    const range = _quickRange(DEFAULT_QUICK_FILTER);
    this._filters.startDate = _isoDate(range.start);
    this._filters.endDate = _isoDate(range.end);
    this._syncFilterControls();
    // Then load Leaflet JS + brand fonts (fonts never block card init)
    _loadBrandFonts();
    await _loadScript(LEAFLET_JS);
    // Other HA cards (e.g. vehicle-info-card) bundle their own Leaflet copy
    // and reassign window.L for their own use once they load. Snapshot our
    // own reference right now so later reassignment elsewhere on the
    // dashboard can't make us mix objects from two different Leaflet
    // instances (that mismatch corrupts internal map state and throws
    // "Cannot read properties of undefined (reading 'x')" inside Leaflet).
    this._L = window.L;
    // Init map and fetch data
    this._scheduleMapInit();
    await this._fetchAndDraw();
  }

  _buildDOM() {
    // Leaflet's positioning rules are inlined in this shadow root's <style>
    // (the map lives in the shadow tree, where a document stylesheet can't
    // reach it).
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          /* Every color token below resolves to a Home Assistant theme
             variable first — the card follows whatever theme (and
             light/dark mode) the user has active. The hex after the comma
             is only a fallback for the rare theme that doesn't define it,
             never the real value. */
          --accent: var(--primary-color, #03a9f4);
          --accent-on: var(--text-primary-color, #fff);
          --good: var(--success-color, #4caf50);
          --bad: var(--error-color, #db4437);
          --font-display: 'Chakra Petch', var(--primary-font-family, sans-serif);
        }
        .card {
          background: var(--card-background-color, #1c1c1e);
          border-radius: 12px;
          overflow: hidden;
          font-family: var(--primary-font-family, sans-serif);
          color: var(--primary-text-color, #fff);
          /* Dashboards put this card in narrow "sections" columns while the
             browser viewport stays desktop-wide — a @media breakpoint never
             fires in that case. Respond to the card's own rendered width
             instead so the instrument strip actually collapses when it's
             squeezed, rather than overflowing its rounded corners. */
          container-type: inline-size;
          container-name: mt-card;
        }

        /* ── Header ──────────────────────────────────────────────────── */
        .card-header {
          display: flex; align-items: center; justify-content: space-between;
          gap: 12px; padding: 18px 20px 14px;
        }
        .card-title {
          font-family: var(--font-display); font-weight: 700; font-size: 1.3rem;
          letter-spacing: .01em; margin: 0; text-wrap: balance;
        }
        .badge-live {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 0.75rem; font-weight: 600;
          color: var(--accent-on); background: var(--accent);
          padding: 4px 10px 4px 8px; border-radius: 100px; white-space: nowrap;
        }
        .badge-live .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent-on); animation: mt-pulse 1.8s ease-in-out infinite; }
        @keyframes mt-pulse { 0%,100% { opacity: 1; } 50% { opacity: .35; } }

        /* ── Instrument strip: the trip-computer readout ────────────────
           Tinted with the theme's own accent over the theme's own card
           surface, so it reads as a distinct "readout" panel in any
           theme (light or dark) instead of forcing one look. */
        .instrument {
          margin: 0 20px 16px;
          background: color-mix(in srgb, var(--accent) 10%, var(--card-background-color, #1c1c1e));
          border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent);
          border-radius: 12px; padding: 14px 4px 12px;
          display: grid; grid-template-columns: repeat(4, 1fr);
        }
        .instrument .stat {
          padding: 0 12px; border-inline-start: 1px solid var(--divider-color, rgba(127,127,127,.2));
          display: flex; flex-direction: column; gap: 2px;
          /* Grid items default to min-width:auto, which refuses to shrink
             below the content's natural (unwrapped) width — that's what
             was pushing the delta text past the panel's rounded corners
             when the card renders narrower than the text needs. */
          min-width: 0;
        }
        .instrument .stat:first-child { padding-inline-start: 4px; border-inline-start: none; }
        .instrument .stat:nth-child(4) { padding-inline-end: 4px; }
        .stat-value {
          font-family: var(--font-display); font-variant-numeric: tabular-nums;
          font-weight: 700; font-size: clamp(1.05rem, 2.6vw, 1.4rem); line-height: 1.15;
          color: var(--primary-text-color, #fff);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .stat-value .unit { font-family: var(--primary-font-family, sans-serif); font-size: 0.56em; font-weight: 500; color: var(--accent); margin-inline-start: 3px; }
        .stat-label { font-size: 0.75rem; color: var(--secondary-text-color, #aaa); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .stat-delta { font-size: 0.72rem; font-weight: 600; font-variant-numeric: tabular-nums; min-height: 1.3em; line-height: 1.3; white-space: nowrap; }
        .stat-delta.neutral { color: var(--secondary-text-color, #aaa); }
        .stat-delta.good { color: var(--good); }
        .stat-delta.bad { color: var(--bad); }
        /* One line naming what every delta above is compared against,
           instead of repeating "vs. anterior" under each figure. */
        .instrument-caption { grid-column: 1 / -1; margin: 10px 4px 0; font-size: 0.72rem; color: var(--secondary-text-color, #aaa); }
        .instrument.is-loading .stat-value, .instrument.is-loading .stat-label,
        .instrument.is-loading .stat-delta, .instrument.is-loading .instrument-caption { visibility: hidden; }

        /* ── Quick filters ───────────────────────────────────────────────
           One row that scrolls sideways on a phone instead of wrapping
           into two ragged lines; the chips run to the card edge so the
           cut-off chip signals there's more. */
        .filter-block { padding-bottom: 14px; }
        .quick-filters {
          display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
          padding: 2px 20px; scroll-padding-inline: 20px;
        }
        .quick-filters::-webkit-scrollbar { display: none; }
        .chip {
          flex: none; font: inherit; font-size: 0.8rem; font-weight: 500;
          background: rgba(127,127,127,0.12); border: 1px solid transparent;
          color: var(--secondary-text-color, #aaa); border-radius: 100px;
          padding: 7px 13px; cursor: pointer;
        }
        .chip:hover { color: var(--primary-text-color, #fff); }
        .chip.is-active { background: var(--accent); color: var(--accent-on); }
        .chip-custom { display: inline-flex; align-items: center; gap: 5px; }
        .chip-custom .caret { font-size: 0.65em; transition: transform .15s; }
        .chip-custom[aria-expanded="true"] .caret { transform: rotate(180deg); }
        .chip:focus-visible, .btn:focus-visible, .filter-clear:focus-visible, input:focus-visible, select:focus-visible {
          outline: 2px solid var(--accent); outline-offset: 2px;
        }

        .custom-range { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 20px 0; padding-top: 12px; border-top: 1px dashed var(--divider-color, rgba(255,255,255,0.12)); }
        .field { display: flex; align-items: center; gap: 6px; background: rgba(127,127,127,0.1); border: 1px solid transparent; border-radius: 100px; padding: 5px 12px; }
        .field label { font-size: 0.75rem; color: var(--secondary-text-color, #aaa); }
        .field input, .field select { border: none; background: transparent; color: inherit; font: inherit; font-size: 0.8rem; outline: none; }
        .field select { cursor: pointer; }
        .field .sep { color: var(--secondary-text-color, #aaa); font-size: 0.76rem; }
        .field:focus-within { border-color: var(--accent); }

        .btn {
          font: inherit; font-size: 0.8rem; font-weight: 600; border: none;
          border-radius: 100px; padding: 8px 16px; cursor: pointer;
        }
        .btn-primary { background: var(--accent); color: var(--accent-on); }
        .btn-primary:hover { filter: brightness(1.1); }

        .filter-summary { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 12px 20px 0; font-size: 0.8rem; color: var(--secondary-text-color, #aaa); }
        .filter-clear {
          font: inherit; font-size: 0.78rem; background: none; border: none;
          color: var(--accent); cursor: pointer; padding: 2px; white-space: nowrap;
        }
        .filter-clear:hover { text-decoration: underline; text-underline-offset: 2px; }
        .filter-clear[hidden] { display: none; }

        /* ── Live position: where the car is now ─────────────────────── */
        .live-strip {
          display: flex; align-items: center; gap: 10px; margin: 12px 20px 0; padding: 9px 12px;
          border-radius: 12px; font-size: 0.8rem;
          background: color-mix(in srgb, var(--accent) 12%, transparent);
          border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
        }
        .live-strip[hidden] { display: none; }
        .live-strip .pin {
          flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--accent);
          box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 28%, transparent);
        }
        .live-strip .where { flex: 1; min-width: 0; }
        .live-strip .where b, .live-strip .where span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .live-strip .where b { font-size: 0.88rem; }
        .live-strip .where span, .live-strip .meta { color: var(--secondary-text-color, #aaa); }
        .live-strip .meta { flex: none; text-align: end; white-space: nowrap; }
        .live-strip .meta b { color: var(--primary-text-color, #fff); font-family: var(--font-display); font-size: 0.9rem; }

        /* A pulse that keeps going out from the car: this position is live. */
        .mt-car .halo { position: absolute; inset: -12px; border-radius: 50%; background: var(--accent); opacity: .2; animation: mt-pulse-out 2.4s ease-out infinite; }
        @keyframes mt-pulse-out { 0% { transform: scale(.5); opacity: .7; } 100% { transform: scale(1.6); opacity: 0; } }
        /* Next fix: the ring fills over LIVE_FIX_INTERVAL_S (its duration is
           set inline), then blinks while the fix is late. */
        .mt-car .ring { position: absolute; inset: -7px; width: 42px; height: 42px; transform: rotate(-90deg); display: none; overflow: visible; }
        .mt-car.driving .ring { display: block; }
        .mt-car .ring circle { fill: none; stroke-width: 3.5; }
        .mt-car .ring .track { stroke: rgba(0,0,0,.35); }
        .mt-car .ring .fill { stroke: #fff; stroke-linecap: round; stroke-dasharray: 113.1; stroke-dashoffset: 113.1; }
        .mt-car .ring .fill.run { animation: mt-fill linear forwards; }
        .mt-car .ring .fill.late { stroke-dashoffset: 0; animation: mt-late 1.2s ease-in-out infinite; }
        @keyframes mt-fill { to { stroke-dashoffset: 0; } }
        @keyframes mt-late { 50% { opacity: .3; } }
        .mt-car .body {
          position: absolute; inset: 0; border-radius: 50%; background: var(--accent);
          border: 3px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.45); display: grid; place-items: center;
        }
        /* Driving: an arrow pointing where it goes. Parked: a car. */
        .mt-car .arrow, .mt-car .parked { width: 14px; height: 14px; fill: #fff; }
        .mt-car .arrow, .mt-car.driving .parked { display: none; }
        .mt-car.driving .arrow { display: block; }

        .follow-btn {
          position: absolute; right: 10px; bottom: 24px; z-index: 800;
          display: inline-flex; align-items: center; gap: 6px;
          font: inherit; font-size: 0.76rem; font-weight: 600; cursor: pointer;
          color: var(--primary-text-color, #fff); background: var(--card-background-color, #1c1c1e);
          border: 1px solid var(--divider-color, rgba(127,127,127,.3)); border-radius: 100px;
          padding: 6px 12px 6px 10px; box-shadow: 0 2px 8px rgba(0,0,0,.3);
        }
        .follow-btn[aria-pressed="true"] { color: var(--accent-on); background: var(--accent); border-color: transparent; }
        .follow-btn[hidden] { display: none; }
        .follow-btn svg { width: 14px; height: 14px; fill: currentColor; }

        /* ── Map container ─────────────────────────────────────────────
           Position MUST be relative so Leaflet's absolute children are
           clipped. No z-index here so we don't create an unwanted
           stacking context that fights the card flow. */
        /* Leaflet lays maps out left to right only: in a right-to-left
           language the map keeps that direction, the rest of the card follows
           the language. */
        #map-container {
          direction: ltr;
          width: calc(100% - 40px);
          height: 340px;
          margin: 4px 20px 18px;
          border-radius: 12px;
          position: relative;
          overflow: hidden;
        }
        #map { width: 100%; height: 100%; }
        /* OSM only serves light tiles. In a dark HA theme, invert just the
           tile pane — routes and markers live in other panes and keep
           their real colors — so the map doesn't glare out of the card. */
        .card.dark .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(.95) contrast(.85) saturate(.4); }

        /* ── Full Leaflet CSS inlined — CDN link is a bonus; these rules
           are the authoritative source so HA's CSP cannot block them. ── */
        .leaflet-container {
          position: relative !important; overflow: hidden !important;
          background: var(--secondary-background-color, #ddd); outline: 0; cursor: grab; -webkit-tap-highlight-color: transparent;
        }
        .leaflet-container:focus { outline: none; }
        .leaflet-container a { color: var(--accent); }
        .leaflet-container a.leaflet-active { outline: 2px solid orange; }

        .leaflet-map-pane, .leaflet-tile, .leaflet-marker-icon, .leaflet-marker-shadow,
        .leaflet-tile-pane, .leaflet-overlay-pane, .leaflet-shadow-pane, .leaflet-marker-pane,
        .leaflet-popup-pane, .leaflet-map-pane canvas, .leaflet-map-pane svg { position: absolute; }

        .leaflet-map-pane { z-index: 2; top: 0; left: 0; }
        .leaflet-tile-pane    { z-index: 2; }
        .leaflet-overlay-pane { z-index: 4; }
        .leaflet-shadow-pane  { z-index: 5; }
        .leaflet-marker-pane  { z-index: 6; }
        .leaflet-tooltip-pane { z-index: 6; }
        .leaflet-popup-pane   { z-index: 7; }

        .leaflet-pane { position: absolute; top: 0; left: 0; }
        .leaflet-pane > svg, .leaflet-pane > canvas { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }

        .leaflet-tile-container { pointer-events: none; }
        .leaflet-tile { position: absolute; image-rendering: auto; }
        .leaflet-zoom-box { width: 0; height: 0; box-sizing: border-box; z-index: 800; }

        .leaflet-control { position: relative; z-index: 800; pointer-events: auto; float: left; clear: both; }
        .leaflet-bottom .leaflet-control { margin-bottom: 5px; }
        .leaflet-top    .leaflet-control { margin-top: 5px; }
        .leaflet-left   .leaflet-control { margin-left: 10px; }
        .leaflet-right  .leaflet-control { margin-right: 10px; }

        .leaflet-bottom, .leaflet-top { position: absolute; z-index: 1000; pointer-events: none; }
        .leaflet-top    { top: 0; }
        .leaflet-bottom { bottom: 0; }
        .leaflet-left   { left: 0; }
        .leaflet-right  { right: 0; }

        .leaflet-control-zoom { border: 1px solid var(--divider-color, rgba(0,0,0,0.2)); border-radius: 8px; overflow: hidden; }
        .leaflet-bar a, .leaflet-bar a:hover {
          background-color: var(--card-background-color, #fff); border-bottom: 1px solid var(--divider-color, #ccc);
          width: 28px; height: 28px; display: block;
          text-align: center; line-height: 28px; text-decoration: none; color: var(--primary-text-color, #000);
        }
        .leaflet-bar a:last-child { border-bottom: none; }
        .leaflet-bar a.leaflet-disabled { cursor: default; color: var(--disabled-text-color, #bbb); }

        .leaflet-zoom-animated { transition: transform 0.25s cubic-bezier(0,0,0.25,1); }
        .leaflet-pan-anim  .leaflet-tile, .leaflet-zoom-anim .leaflet-tile { transition: none; }
        .leaflet-zoom-anim .leaflet-zoom-animated { will-change: transform; }

        /* Doubled-up selector: leaflet.css (also loaded) paints this box
           white with .leaflet-container .leaflet-control-attribution. */
        .leaflet-container .leaflet-control-attribution, .leaflet-control-scale-line {
          padding: 0 6px; background: color-mix(in srgb, var(--card-background-color, #fff) 85%, transparent);
          color: var(--secondary-text-color, #555); border-top-left-radius: 6px;
          font-size: 11px; white-space: nowrap; overflow: hidden;
        }
        .leaflet-control-attribution a { text-decoration: none; }
        .leaflet-control-attribution a:hover { text-decoration: underline; }

        .leaflet-tooltip {
          position: absolute; background: #fff; border: 1px solid #fff;
          border-radius: 3px; padding: 6px; white-space: nowrap;
          color: #333; font-size: 12px; box-shadow: 0 1px 3px rgba(0,0,0,.4);
          pointer-events: none; z-index: 900;
        }
        .leaflet-fade-anim .leaflet-popup { opacity: 0; transition: opacity 0.2s linear; }
        .leaflet-fade-anim .leaflet-map-pane .leaflet-popup { opacity: 1; }

        /* ── Logbook: trips grouped by day ──────────────────────────────
           Each trip is a two-stop itinerary. Its rail is the same color
           as its line on the map (start filled, end hollow), so a row
           and its route read as one thing. */
        .trip-list {
          position: relative; /* offsetParent for keeping the open trip in view */
          max-height: 380px; overflow-y: auto; overscroll-behavior: contain;
          border-top: 1px solid var(--divider-color, rgba(255,255,255,0.08));
        }
        .day-head {
          position: sticky; top: 0; z-index: 1;
          display: flex; justify-content: space-between; align-items: baseline; gap: 12px;
          padding: 12px 20px 6px;
          background: var(--card-background-color, #1c1c1e);
          font-size: 0.78rem; font-weight: 600; color: var(--secondary-text-color, #aaa);
        }
        .day-head .day-km { font-weight: 500; font-variant-numeric: tabular-nums; }
        .trip {
          display: grid; grid-template-columns: 12px auto minmax(0, 1fr) auto;
          column-gap: 12px; row-gap: 4px; align-items: center;
          width: 100%; margin: 0; padding: 8px 20px; border: none; background: none;
          color: inherit; font: inherit; font-size: 0.86rem; line-height: 1.3;
          text-align: start; cursor: pointer;
        }
        .trip:hover { background: rgba(127,127,127,0.08); }
        .trip[aria-expanded="true"] { background: rgba(127,127,127,0.12); }
        .trip:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
        /* Mirrors the map dimming: once something's selected, everything
           else steps back so the pair (row + route) reads as one unit. */
        .trip-list.has-selection .trip:not([aria-expanded="true"]) { opacity: .45; }
        .trip-list.has-selection .trip:not([aria-expanded="true"]):hover { opacity: .75; }

        .rail { grid-row: 1 / 3; align-self: stretch; position: relative; }
        .rail::before {
          /* Stops at the end dot's edge so the hollow dot stays hollow
             over any row background (hover, selected). */
          content: ""; position: absolute; left: 50%; top: .65em; bottom: calc(.65em + 4.5px);
          width: 2px; transform: translateX(-50%); background: var(--route-color); opacity: .4;
        }
        .rail i {
          position: absolute; left: 50%; width: 9px; height: 9px; border-radius: 50%;
          box-sizing: border-box; transform: translate(-50%, -50%);
        }
        .rail .from { top: .65em; background: var(--route-color); }
        .rail .to { top: calc(100% - .65em); border: 2px solid var(--route-color); }
        .trip .time { font-size: 0.8rem; font-variant-numeric: tabular-nums; color: var(--secondary-text-color, #aaa); }
        .trip .place { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .trip .place .town { color: var(--secondary-text-color, #aaa); }
        .trip .val { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .trip .val.energy { font-size: 0.8rem; color: var(--secondary-text-color, #aaa); }

        /* Expanded trip — opens right under its row, not at the bottom of
           a list that may be scrolled out of sight. Indented to line up
           with the time column. */
        .trip-detail { padding: 2px 20px 14px 44px; background: rgba(127,127,127,0.12); font-size: 0.8rem; }
        .trip-detail .where { margin: 0 0 12px; color: var(--secondary-text-color, #aaa); line-height: 1.45; }
        .trip-detail .where span { color: var(--primary-text-color, #fff); }
        .trip-detail dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 12px; margin: 0; }
        .trip-detail dt { font-size: 0.72rem; color: var(--secondary-text-color, #aaa); }
        .trip-detail dd { margin: 2px 0 0; font-weight: 600; font-variant-numeric: tabular-nums; }

        /* ── Empty & loading states ──────────────────────────────────── */
        .empty-state { margin: 16px 20px 20px; padding: 30px 16px; text-align: center; border: 1px dashed var(--divider-color, rgba(255,255,255,0.15)); border-radius: 12px; }
        .empty-title { font-family: var(--font-display); font-weight: 700; font-size: 1rem; margin: 0 0 6px; }
        .empty-body { font-size: 0.82rem; color: var(--secondary-text-color, #aaa); max-width: 40ch; margin: 0 auto 14px; }
        .skeleton {
          background: linear-gradient(90deg, rgba(127,127,127,0.12) 25%, rgba(127,127,127,0.24) 50%, rgba(127,127,127,0.12) 75%);
          background-size: 200% 100%; border-radius: 6px; animation: mt-shimmer 1.6s ease-in-out infinite;
        }
        @keyframes mt-shimmer { to { background-position: -200% 0; } }
        .skel-row { display: grid; grid-template-columns: 12px 1fr 48px; gap: 12px; align-items: center; padding: 10px 20px; }
        .skel-row .skeleton.dot { width: 9px; height: 9px; border-radius: 50%; }
        .skel-row .skeleton.line { height: 12px; }
        .skel-row .skeleton.line.short { width: 40%; margin-top: 6px; }

        /* Container queries react to this card's own rendered width, not
           the browser viewport — the correct signal in a dashboard where
           the same card can sit in a wide single-column view or a narrow
           "sections" grid column regardless of window size. */
        @container mt-card (max-width: 600px) {
          .instrument { grid-template-columns: repeat(2, 1fr); row-gap: 12px; }
          .instrument .stat:nth-child(3) { border-inline-start: none; padding-inline-start: 4px; }
          .instrument .stat:nth-child(2) { padding-inline-end: 4px; }
          .trip-detail dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        /* Even a 2-column instrument can get tight in a very narrow
           column — drop to a single column rather than let it overflow. */
        @container mt-card (max-width: 300px) {
          .instrument { grid-template-columns: 1fr; }
          .instrument .stat { border-inline-start: none; padding: 8px 4px 0; border-top: 1px solid var(--divider-color, rgba(127,127,127,.2)); }
          .instrument .stat:first-child { border-top: none; padding-top: 0; }
        }

        @media (prefers-reduced-motion: reduce) {
          .badge-live .dot { animation: none; }
          .mt-car .ring .fill.late { animation: none; }
          .mt-car .halo { animation: none; }
          .skeleton { animation: none; background: rgba(127,127,127,0.18); }
          .chip-custom .caret { transition: none; }
        }
      </style>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title" id="card-title"></h2>
          <span id="active-badge" class="badge-live" style="display:none"><span class="dot"></span>${_t("driving")}</span>
        </div>

        <div class="instrument" id="instrument"></div>

        <div class="filter-block">
          <div class="quick-filters" role="group" aria-label="${_t("filter.group")}">
            ${QUICK_FILTERS.map(key => `<button class="chip" data-key="${key}">${_quickLabel(key)}</button>`).join("")}
            <button class="chip chip-custom" id="chip-custom" aria-expanded="false">${_t("filter.custom")} <span class="caret">▾</span></button>
          </div>
          <div class="custom-range" id="custom-range" style="display:none">
            <div class="field"><label for="f-start">${_t("from")}</label><input type="date" id="f-start"></div>
            <div class="field"><label for="f-end">${_t("to")}</label><input type="date" id="f-end"></div>
            <div class="field">
              <label for="f-hour-start">${_t("hours")}</label>
              <select id="f-hour-start">${Array.from({length:24}, (_,h) => `<option value="${h}">${_pad2(h)}:00</option>`).join("")}</select>
              <span class="sep">–</span>
              <select id="f-hour-end">${Array.from({length:24}, (_,h) => `<option value="${h}"${h===23?" selected":""}>${_pad2(h)}:00</option>`).join("")}</select>
            </div>
            <button class="btn btn-primary" id="btn-apply-custom">${_t("apply")}</button>
          </div>
          <div class="filter-summary">
            <span id="filter-summary-text"></span>
            <button class="filter-clear" id="btn-clear-filter" hidden>${_t("backToDefault")}</button>
          </div>
        </div>

        <section class="live-strip" id="live-strip" aria-label="${_t("live.position")}" hidden>
          <span class="pin" aria-hidden="true"></span>
          <span class="where"><b id="live-place"></b><span id="live-ago"></span></span>
          <span class="meta" id="live-meta"></span>
        </section>

        <div id="map-container">
          <div id="map"></div>
          <button class="follow-btn" id="btn-follow" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.94 3A9 9 0 0 0 13 3.06V1h-2v2.06A9 9 0 0 0 3.06 11H1v2h2.06A9 9 0 0 0 11 20.94V23h2v-2.06A9 9 0 0 0 20.94 13H23v-2h-2.06zM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"/></svg>
            <span></span>
          </button>
        </div>

        <div class="trip-list" id="trip-list"></div>
      </div>
    `;
    this.shadowRoot.getElementById("card-title").textContent = this._config.title || _t("title");
    this._applyTheme();

    this.shadowRoot.querySelectorAll(".chip[data-key]").forEach(chip => {
      chip.addEventListener("click", () => this._setQuickFilter(chip.dataset.key));
    });
    this.shadowRoot.getElementById("chip-custom").addEventListener("click", () => this._toggleCustomRange());
    this.shadowRoot.getElementById("btn-apply-custom").addEventListener("click", () => this._applyCustomRange());
    this.shadowRoot.getElementById("btn-clear-filter").addEventListener("click", () => this._clearFilter());
    this.shadowRoot.getElementById("btn-follow").addEventListener("click", () => this._showCar());
  }

  disconnectedCallback() {
    clearInterval(this._liveTimer);
    this._liveTimer = null;
  }

  connectedCallback() {
    // "Updated 2 min ago" has to age even when no state changes.
    if (!this._liveTimer) this._liveTimer = setInterval(() => this._renderLiveAgo(), 15000);
    // HA sometimes re-attaches the element after navigation. Re-validate the
    // map size so tiles repaint correctly, and retry init if it never ran.
    if (this._map) {
      requestAnimationFrame(() => this._map && this._map.invalidateSize());
    } else if (this._rendered) {
      this._scheduleMapInit();
    }
  }

  _scheduleMapInit(attempt = 0) {
    // Retry until the shadow-DOM container has non-zero dimensions.
    // HA can set `hass` (triggering _init) before the element is visible,
    // so Leaflet would init on a 0×0 box and place tiles in wrong positions.
    requestAnimationFrame(() => {
      const el = this.shadowRoot && this.shadowRoot.getElementById("map");
      if (!el) return;
      const { width, height } = el.getBoundingClientRect();
      if (width === 0 || height === 0) {
        if (attempt < 30) {
          setTimeout(() => this._scheduleMapInit(attempt + 1), 150);
        }
        return;
      }
      this._initMap();
    });
  }

  _initMap() {
    if (this._map) return;
    if (!this._L) return;

    const el = this.shadowRoot && this.shadowRoot.getElementById("map");
    if (!el) return;

    // Final dimension guard
    const { width, height } = el.getBoundingClientRect();
    if (width === 0 || height === 0) {
      setTimeout(() => this._scheduleMapInit(), 200);
      return;
    }

    // Until there are trips to fit, show the area around the HA home
    // location; the whole world if it isn't set.
    const home = this._hass?.config;
    const center = home && home.latitude != null && home.longitude != null
      ? [[home.latitude, home.longitude], 11] : [[20, 0], 2];
    this._map = this._L.map(el, {
      zoomControl: true,
      preferCanvas: true,
    }).setView(...center);

    // OSM's tile servers answer requests without a Referer with a 403
    // "Access blocked" tile. HA's frontend sets
    // <meta name="referrer" content="same-origin">, so tiles inherit "send
    // nothing cross-origin" — override it per tile so OSM gets our origin.
    // Single host, not {s}. subdomains: OSM deprecated those.
    this._L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a>",
      maxZoom: 19,
      referrerPolicy: "strict-origin-when-cross-origin",
    }).addTo(this._map);

    // Moving the map by hand means the user wants to look elsewhere: stop
    // dragging it back to the car until they ask again.
    this._map.on("dragstart", () => { this._follow = false; this._updateLive(true); });
    this._carMarker = this._carTrail = null; // they belonged to the previous map, if any

    this._map.invalidateSize({ animate: false });

    // Re-invalidate at several intervals to cover:
    // - HA card editor dialog open animation
    // - Lovelace panel transition
    // - Any other deferred layout change
    [100, 300, 600, 1200, 2500].forEach(ms =>
      setTimeout(() => this._map && this._map.invalidateSize({ animate: false }), ms)
    );

    // Disconnect any observers left over from a previous _initMap() call
    // (e.g. after the dblclick reset below) so they don't pile up.
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this._intersectionObserver) this._intersectionObserver.disconnect();

    if (window.ResizeObserver) {
      this._resizeObserver = new ResizeObserver(entries => {
        if (!this._map) return;
        const { width, height } = entries[0].contentRect;
        if (width > 0 && height > 0) this._map.invalidateSize({ animate: false });
      });
      this._resizeObserver.observe(el);
    }

    // IntersectionObserver: re-validate when card enters viewport after
    // being off-screen (e.g. HA tab switch, panel slide-in animation).
    if (window.IntersectionObserver) {
      this._intersectionObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && this._map) {
            this._map.invalidateSize({ animate: false });
          }
        });
      }, { threshold: 0.1 });
      this._intersectionObserver.observe(this);
    }

    // Double-click on map container forces full re-init (emergency escape
    // hatch). Registered once per DOM build, not per _initMap() call, so it
    // doesn't stack up across re-inits.
    const container = this.shadowRoot.getElementById("map-container");
    if (container && !this._dblclickBound) {
      this._dblclickBound = true;
      container.addEventListener("dblclick", () => {
        if (this._map) {
          this._map.remove();
          this._map = null;
          this._scheduleMapInit();
        }
      });
    }

    // If data was already fetched before map was ready, draw now
    if (this._trips.length > 0) this._drawMap();
    this._updateLive(true);
  }

  // ── Filters ──────────────────────────────────────────────────────────

  _setQuickFilter(key) {
    const range = _quickRange(key);
    if (!range) return;
    this._quickFilter = key;
    this._follow = false;
    this._filters.startDate = _isoDate(range.start);
    this._filters.endDate = _isoDate(range.end);
    this._filters.hourStart = 0;
    this._filters.hourEnd = 23;
    this._syncFilterControls();
    this._fetchAndDraw();
  }

  _toggleCustomRange() {
    const panel = this.shadowRoot.getElementById("custom-range");
    const chip = this.shadowRoot.getElementById("chip-custom");
    const open = panel.style.display !== "none";
    if (open) {
      panel.style.display = "none";
      chip.setAttribute("aria-expanded", "false");
      return;
    }
    panel.style.display = "flex";
    chip.setAttribute("aria-expanded", "true");
    this.shadowRoot.getElementById("f-start").value = this._filters.startDate || "";
    this.shadowRoot.getElementById("f-end").value = this._filters.endDate || "";
    this.shadowRoot.getElementById("f-hour-start").value = String(this._filters.hourStart);
    this.shadowRoot.getElementById("f-hour-end").value = String(this._filters.hourEnd);
  }

  _applyCustomRange() {
    const start = this.shadowRoot.getElementById("f-start").value;
    const end = this.shadowRoot.getElementById("f-end").value;
    if (!start || !end) return;
    this._quickFilter = "custom";
    this._follow = false;
    this._filters.startDate = start;
    this._filters.endDate = end;
    this._filters.hourStart = parseInt(this.shadowRoot.getElementById("f-hour-start").value, 10) || 0;
    this._filters.hourEnd = parseInt(this.shadowRoot.getElementById("f-hour-end").value, 10);
    if (Number.isNaN(this._filters.hourEnd)) this._filters.hourEnd = 23;
    this._syncFilterControls();
    this._fetchAndDraw();
  }

  _clearFilter() {
    this._setQuickFilter(DEFAULT_QUICK_FILTER);
  }

  _syncFilterControls() {
    this.shadowRoot.querySelectorAll(".chip[data-key]").forEach(chip => {
      const active = chip.dataset.key === this._quickFilter;
      chip.classList.toggle("is-active", active);
      if (active) chip.setAttribute("aria-pressed", "true");
      else chip.removeAttribute("aria-pressed");
    });
    // Only offered once you've moved off the default — on the default it
    // would be a button that does nothing.
    const clear = this.shadowRoot.getElementById("btn-clear-filter");
    if (clear) clear.hidden = this._quickFilter === DEFAULT_QUICK_FILTER;
    if (this._quickFilter !== "custom") {
      const panel = this.shadowRoot.getElementById("custom-range");
      const chip = this.shadowRoot.getElementById("chip-custom");
      if (panel) panel.style.display = "none";
      if (chip) chip.setAttribute("aria-expanded", "false");
    }
  }

  // ── Data ─────────────────────────────────────────────────────────────

  async _fetchAndDraw() {
    // Overlapping requests (e.g. clicking two chips fast) are allowed on
    // purpose: the sequence number makes the latest filter win and any
    // older response — including the slower "previous period" fetch
    // below — get dropped. Skipping the new request instead would leave
    // the new chip highlighted over the old filter's data.
    const seq = ++this._fetchSeq;

    this._renderSkeleton();

    const { startDate, endDate, hourStart, hourEnd } = this._filters;
    const params = new URLSearchParams({ limit: 200 });
    if (startDate) params.set("start_date", startDate);
    if (endDate)   params.set("end_date", endDate);
    if (hourStart > 0)  params.set("hour_start", hourStart);
    if (hourEnd < 23)   params.set("hour_end", hourEnd);

    let trips = [], activeTrip = null;
    try {
      // callApi, not fetch with a copied token: HA refreshes the access
      // token every 30 minutes, and a copy taken at load time expires.
      const data = await this._hass.callApi("GET", `mercedes_trips/trips?${params}`);
      trips = data.trips || [];
      activeTrip = data.active_trip || null;
      this._live = data.live && data.live.tracker ? data.live : null;
    } catch (e) {
      console.error("Mercedes Logbook card: fetch error", e);
    }

    // A newer filter already superseded this one. Checked before touching
    // this._trips: a stale response landing late must not swap the data
    // out from under rows rendered for the newer filter.
    if (seq !== this._fetchSeq) return;
    this._trips = trips;
    this._activeTrip = activeTrip;

    // A selection from a previous filter that fell out of the new range
    // would otherwise leave every route/row dimmed with nothing highlighted.
    if (this._selectedTrip && !this._trips.some(t => t.id === this._selectedTrip.id)) {
      this._selectedTrip = null;
    }

    this._prevTotals = null;
    this._renderInstrument();
    this._renderFilterSummary();
    const badge = this.shadowRoot.getElementById("active-badge");
    if (badge) badge.style.display = this._activeTrip ? "inline-flex" : "none";
    // Leaflet errors (e.g. from a global L conflict with another map card
    // on the same dashboard) must not prevent the trip list from rendering.
    try {
      this._drawMap();
    } catch (e) {
      console.error("Mercedes Logbook card: map render error", e);
    }
    this._renderList();
    this._updateLive(true);

    this._fetchPreviousTotals(seq);
  }

  async _fetchPreviousTotals(seq) {
    const { startDate, endDate, hourStart, hourEnd } = this._filters;
    if (!startDate || !endDate) return;
    const prev = _previousRange(startDate, endDate);
    const params = new URLSearchParams({
      start_date: _isoDate(prev.start),
      end_date: _isoDate(prev.end),
    });
    if (hourStart > 0) params.set("hour_start", hourStart);
    if (hourEnd < 23)  params.set("hour_end", hourEnd);

    try {
      const totals = await this._hass.callApi("GET", `mercedes_trips/totals?${params}`);
      if (seq !== this._fetchSeq) return; // filter changed again while this was in flight
      this._prevTotals = totals;
      this._renderInstrument();
    } catch (e) {
      console.error("Mercedes Logbook card: previous-period fetch error", e);
    }
  }

  _computeCurrentTotals() {
    const distance = this._trips.reduce((s, t) => s + (t.distance_km || 0), 0);
    const kwh = this._trips.reduce((s, t) => s + (t.kwh_used || 0), 0);
    const count = this._trips.length;
    const avg = distance > 0 ? (kwh / distance) * 100 : null;
    return { distance, kwh, count, avg };
  }

  // Renders "▲ 12 %". What it's compared against is said once, in the
  // caption under the readout. `judged` marks stats where one direction
  // is objectively better (lower consumption), so the color carries
  // meaning; otherwise the delta is informational only (driving more
  // isn't "bad") and stays in a neutral tone.
  _deltaBadge(curr, prev, { percent = true, judged = false } = {}) {
    if (prev == null || curr == null) return `<span class="stat-delta neutral">&nbsp;</span>`;
    let text, isUp;
    if (percent) {
      if (!prev) return `<span class="stat-delta neutral">${_t("newValue")}</span>`;
      const pct = ((curr - prev) / prev) * 100;
      isUp = pct >= 0;
      text = `${isUp ? "▲" : "▼"} ${Math.abs(pct).toFixed(0)} %`;
    } else {
      const diff = curr - prev;
      isUp = diff >= 0;
      text = `${isUp ? "▲" : "▼"} ${Math.abs(Math.round(diff))}`;
    }
    const cls = judged ? (isUp ? "bad" : "good") : "neutral";
    return `<span class="stat-delta ${cls}">${text}</span>`;
  }

  _comparisonCaption() {
    const { startDate, endDate } = this._filters;
    if (!startDate || !endDate) return "";
    const days = Math.round((new Date(`${endDate}T00:00:00`) - new Date(`${startDate}T00:00:00`)) / 86400000) + 1;
    return days === 1 ? _t("vsPrevDay") : _t("vsPrevDays", { days });
  }

  _renderSkeleton() {
    const instrument = this.shadowRoot.getElementById("instrument");
    if (instrument) {
      instrument.classList.add("is-loading");
      if (!instrument.children.length) {
        instrument.innerHTML = Array.from({ length: 4 }).map(() => `
          <div class="stat"><div class="stat-value">0</div><div class="stat-label">&nbsp;</div></div>
        `).join("");
      }
    }
    const list = this.shadowRoot.getElementById("trip-list");
    if (list) {
      list.classList.remove("has-selection");
      list.innerHTML = Array.from({ length: 4 }).map(() => `
        <div class="skel-row">
          <div class="skeleton dot"></div>
          <div><div class="skeleton line"></div><div class="skeleton line short"></div></div>
          <div class="skeleton line" style="height:10px"></div>
        </div>`).join("");
    }
  }

  _renderInstrument() {
    const el = this.shadowRoot.getElementById("instrument");
    if (!el) return;
    el.classList.remove("is-loading");

    const cur = this._computeCurrentTotals();
    const prev = this._prevTotals;
    const prevAvg = prev && prev.distance_km > 0 ? (prev.kwh_used / prev.distance_km) * 100 : null;

    el.innerHTML = `
      <div class="stat">
        <div class="stat-value">${_fmtKm(cur.distance)}<span class="unit">km</span></div>
        <div class="stat-label">${_t("distance")}</div>
        ${this._deltaBadge(cur.distance, prev ? prev.distance_km : null)}
      </div>
      <div class="stat">
        <div class="stat-value">${cur.count}</div>
        <div class="stat-label">${_t("trips")}</div>
        ${this._deltaBadge(cur.count, prev ? prev.trip_count : null, { percent: false })}
      </div>
      <div class="stat">
        <div class="stat-value">${_fmtNum(cur.kwh, 1)}<span class="unit">kWh</span></div>
        <div class="stat-label">${_t("energy")}</div>
        ${this._deltaBadge(cur.kwh, prev ? prev.kwh_used : null)}
      </div>
      <div class="stat">
        <div class="stat-value">${cur.avg != null ? _fmtNum(cur.avg, 1) : "—"}<span class="unit">kWh/100 km</span></div>
        <div class="stat-label">${_t("avgConsumption")}</div>
        ${cur.avg != null ? this._deltaBadge(cur.avg, prevAvg, { judged: true }) : `<span class="stat-delta neutral">&nbsp;</span>`}
      </div>
      <div class="instrument-caption">${this._comparisonCaption()}</div>
    `;
  }

  // Just the dates — the trip count already sits in the readout above.
  _renderFilterSummary() {
    const el = this.shadowRoot.getElementById("filter-summary-text");
    if (!el) return;
    const { startDate, endDate, hourStart, hourEnd } = this._filters;
    let text = startDate && endDate ? _formatRange(startDate, endDate) : _t("allHistory");
    if (hourStart > 0 || hourEnd < 23) text += _t("hourRange", { from: _pad2(hourStart), to: _pad2(hourEnd) });
    el.textContent = text;
  }

  _drawMap() {
    if (!this._map || !this._L) return;

    this._mapLayers.forEach(l => l.remove());
    this._mapLayers = [];
    this._mapLayersByTrip = new Map();

    let bounds = null;
    const extendBounds = (pts) => {
      pts.forEach(p => {
        if (bounds) bounds.extend(p);
        else bounds = this._L.latLngBounds(p, p);
      });
    };

    this._trips.forEach((trip, i) => {
      const color = ROUTE_COLORS[i % ROUTE_COLORS.length];
      const waypoints = (trip.waypoints || [])
        .filter(w => w && w.length >= 2)
        .map(w => [w[0], w[1]]);

      let points = waypoints.length >= 2 ? waypoints : [];
      if (points.length === 0) {
        if (trip.start_lat && trip.start_lon) points.push([trip.start_lat, trip.start_lon]);
        if (trip.end_lat && trip.end_lon)     points.push([trip.end_lat, trip.end_lon]);
      }

      // Downsample very dense tracks so the browser doesn't choke on
      // long trips (hours of GPS points every 30s) when rendering/fitting.
      if (points.length > MAX_TRIP_POINTS) {
        const stride = Math.ceil(points.length / MAX_TRIP_POINTS);
        const sampled = points.filter((_, idx) => idx % stride === 0);
        if (sampled[sampled.length - 1] !== points[points.length - 1]) {
          sampled.push(points[points.length - 1]);
        }
        points = sampled;
      }

      const layers = {};

      if (points.length >= 2) {
        const line = this._L.polyline(points, { color, weight: 3, opacity: 0.85 }).addTo(this._map);
        line.on("click", () => this._selectTrip(trip));
        this._mapLayers.push(line);
        layers.line = line;
        extendBounds(points);
      }

      if (trip.start_lat && trip.start_lon) {
        const m = this._L.circleMarker([trip.start_lat, trip.start_lon], {
          radius: 5, color: "#fff", fillColor: color, fillOpacity: 1, weight: 2,
        }).addTo(this._map);
        m.bindTooltip(
          `${_formatDate(trip.start_time)} ${_formatTime(trip.start_time)}<br>${_esc(trip.start_address || "")}`,
          { direction: "top" }
        );
        m.on("click", () => this._selectTrip(trip));
        this._mapLayers.push(m);
        layers.startMarker = m;
      }
      if (trip.end_lat && trip.end_lon) {
        const m = this._L.circleMarker([trip.end_lat, trip.end_lon], {
          radius: 5, color: "#fff", fillColor: "#555", fillOpacity: 1, weight: 2,
        }).addTo(this._map);
        m.on("click", () => this._selectTrip(trip));
        this._mapLayers.push(m);
        layers.endMarker = m;
      }

      this._mapLayersByTrip.set(trip.id, layers);
    });

    // While the map follows the car, the car decides the view.
    if (bounds && !this._following()) {
      try { this._map.fitBounds(bounds, { padding: [20, 20] }); } catch { /* keep the current view */ }
    }

    this._applyMapSelection();
    setTimeout(() => this._map && this._map.invalidateSize(), 150);
  }

  // Dims every trip on the map except the selected one (thicker line,
  // brought to front) so it's unambiguous which route is which once more
  // than a couple overlap. No-op (everything back to full opacity) when
  // nothing is selected.
  _applyMapSelection() {
    if (!this._mapLayersByTrip) return;
    const selectedId = this._selectedTrip ? this._selectedTrip.id : null;
    this._mapLayersByTrip.forEach(({ line, startMarker, endMarker }, id) => {
      const isSelected = selectedId != null && id === selectedId;
      const dimmed = selectedId != null && !isSelected;
      if (line) {
        line.setStyle({ opacity: dimmed ? 0.15 : 0.9, weight: isSelected ? 5 : 3 });
        if (isSelected) line.bringToFront();
      }
      [startMarker, endMarker].forEach(m => {
        if (!m) return;
        m.setStyle({ opacity: dimmed ? 0.25 : 1, fillOpacity: dimmed ? 0.25 : 1 });
        if (isSelected) m.bringToFront();
      });
    });
  }

  _renderList() {
    const list = this.shadowRoot.getElementById("trip-list");
    if (!list) return;

    if (this._trips.length === 0) {
      // Point somewhere that actually widens the view: this month, or the
      // whole year if this month is what came back empty.
      const next = this._quickFilter === "month" ? "year" : "month";
      list.classList.remove("has-selection");
      list.innerHTML = `
        <div class="empty-state">
          <p class="empty-title">${_t("emptyTitle")}</p>
          <p class="empty-body">${_t("emptyBody")}</p>
          <button class="btn btn-primary" id="empty-cta">${_t(`show.${next}`)}</button>
        </div>`;
      const cta = this.shadowRoot.getElementById("empty-cta");
      if (cta) cta.addEventListener("click", () => this._setQuickFilter(next));
      return;
    }

    // The town is only worth showing when it isn't the usual one — on a
    // phone it otherwise eats the room the street names need.
    const townCount = new Map();
    this._trips.forEach(t => [t.start_address, t.end_address].forEach(a => {
      const { town } = _splitAddress(a);
      if (town) townCount.set(town, (townCount.get(town) || 0) + 1);
    }));
    const homeTown = [...townCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const place = (addr) => {
      const { street, town } = _splitAddress(addr);
      const showTown = town && town !== homeTown && town !== street;
      return `${_esc(street)}${showTown ? `<span class="town">, ${_esc(town)}</span>` : ""}`;
    };

    // Trips arrive newest first; group consecutive ones by local day.
    const days = [];
    this._trips.forEach((trip, i) => {
      const key = _isoDate(new Date(trip.start_time));
      let day = days[days.length - 1];
      if (!day || day.key !== key) days.push(day = { key, items: [], km: 0 });
      day.items.push({ trip, i });
      day.km += trip.distance_km || 0;
    });

    const selectedId = this._selectedTrip ? this._selectedTrip.id : null;
    list.classList.toggle("has-selection", selectedId != null);
    list.innerHTML = days.map(day => `
      <section aria-label="${_esc(_dayLabel(day.key))}">
        <div class="day-head"><span>${_esc(_dayLabel(day.key))}</span><span class="day-km">${_fmtKm(day.km)} km</span></div>
        ${day.items.map(({ trip, i }) => {
          const open = trip.id === selectedId;
          return `
            <button class="trip" data-idx="${i}" aria-expanded="${open}" style="--route-color:${ROUTE_COLORS[i % ROUTE_COLORS.length]}">
              <span class="rail" aria-hidden="true"><i class="from"></i><i class="to"></i></span>
              <span class="time">${_formatTime(trip.start_time)}</span>
              <span class="place">${place(trip.start_address)}</span>
              <span class="val">${_fmtKm(trip.distance_km)} km</span>
              <span class="time">${_formatTime(trip.end_time)}</span>
              <span class="place">${place(trip.end_address)}</span>
              <span class="val energy">${trip.kwh_used != null ? `${_fmtNum(trip.kwh_used, 1)} kWh` : "—"}</span>
            </button>
            ${open ? this._tripDetailHTML(trip) : ""}`;
        }).join("")}
      </section>`).join("");

    list.querySelectorAll(".trip").forEach(row => {
      row.addEventListener("click", () => this._selectTrip(this._trips[Number(row.dataset.idx)]));
    });
  }

  _tripDetailHTML(trip) {
    const avg = trip.avg_kwh_per_100km != null ? `${_fmtNum(trip.avg_kwh_per_100km, 1)} kWh/100 km` : "—";
    const soc = trip.soc_used != null ? `${_fmtNum(trip.soc_used, 0)} %` : "—";
    const odo = trip.start_odometer != null && trip.end_odometer != null
      ? `${_fmtKm(trip.start_odometer)} → ${_fmtKm(trip.end_odometer)} km` : "—";
    return `
      <div class="trip-detail">
        <p class="where">
          ${_t("departure")}: <span>${_esc(trip.start_address || _t("unknownPlace"))}</span><br>
          ${_t("arrival")}: <span>${_esc(trip.end_address || _t("unknownPlace"))}</span>
        </p>
        <dl>
          <div><dt>${_t("duration")}</dt><dd>${_formatDuration(trip.start_time, trip.end_time)}</dd></div>
          <div><dt>${_t("consumption")}</dt><dd>${avg}</dd></div>
          <div><dt>${_t("batteryUsed")}</dt><dd>${soc}</dd></div>
          <div><dt>${_t("odometer")}</dt><dd>${odo}</dd></div>
        </dl>
      </div>`;
  }

  // Keeps the open trip (row + its detail) visible inside the list's own
  // scroll box — never scrolls the dashboard itself.
  _revealSelectedRow() {
    const list = this.shadowRoot.getElementById("trip-list");
    const row = list && list.querySelector('.trip[aria-expanded="true"]');
    if (!row) return;
    const head = row.parentElement.querySelector(".day-head");
    const detail = row.nextElementSibling && row.nextElementSibling.classList.contains("trip-detail")
      ? row.nextElementSibling : row;
    const top = row.offsetTop - (head ? head.offsetHeight : 0);
    const bottom = detail.offsetTop + detail.offsetHeight;
    let target = null;
    if (top < list.scrollTop) target = top;
    else if (bottom > list.scrollTop + list.clientHeight) target = Math.min(top, bottom - list.clientHeight);
    if (target == null) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
  }

  _selectTrip(trip) {
    // Clicking the already-selected trip again deselects it — the only way
    // back to seeing every route at full opacity without changing filters.
    const deselecting = this._selectedTrip && this._selectedTrip.id === trip.id;
    this._selectedTrip = deselecting ? null : trip;
    if (!deselecting) this._follow = false;
    this._renderList();
    if (!deselecting) this._revealSelectedRow();

    if (!this._map || !this._L) return;
    this._applyMapSelection();
    if (deselecting) return;

    const pts = (trip.waypoints || []).filter(w => w && w.length >= 2).map(w => [w[0], w[1]]);
    const fallback = [
      trip.start_lat && trip.start_lon ? [trip.start_lat, trip.start_lon] : null,
      trip.end_lat   && trip.end_lon   ? [trip.end_lat, trip.end_lon] : null,
    ].filter(Boolean);
    const bounds = pts.length >= 2 ? pts : fallback;
    if (bounds.length > 0) {
      try { this._map.fitBounds(this._L.latLngBounds(bounds), { padding: [30, 30], maxZoom: 14 }); } catch { /* keep the current view */ }
    }
  }

  // ── Live position ────────────────────────────────────────────────────
  // The car's tracker (mbapi2020) and the integration's "trip in progress"
  // sensor are ordinary entities: Home Assistant pushes their states to the
  // card through `hass`, so the car moves with no requests of its own. This
  // runs on every hass update and returns at once unless one of the car's
  // entities changed.

  _liveStates() {
    const states = this._hass?.states || {}, ids = this._live;
    return [ids.tracker, ids.soc, ids.range, ids.active_trip].map(id => (id ? states[id] : undefined));
  }

  _driving() {
    const active = this._live?.active_trip && this._hass?.states?.[this._live.active_trip];
    return active ? active.state === "active" : !!this._activeTrip;
  }

  _carPosition() {
    const a = this._live && this._hass?.states?.[this._live.tracker]?.attributes;
    if (!a || a.latitude == null || a.longitude == null) return null;
    const lat = Number(a.latitude), lon = Number(a.longitude);
    return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
  }

  _following() {
    return this._follow && this._driving() && !!this._carPosition();
  }

  _updateLive(force = false) {
    if (!this._live || !this._hass || !this.shadowRoot.getElementById("live-strip")) return;
    const seen = this._liveStates();
    if (!force && seen.every((st, i) => st === this._liveSeen[i])) return;
    const wasActive = this._liveSeen[3]?.state;
    this._liveSeen = seen;

    // A trip starting or ending changes the list, the totals and the badge:
    // fetch them again (that calls back here). A new trip is followed.
    const nowActive = seen[3]?.state;
    if (wasActive && nowActive && wasActive !== nowActive && (nowActive === "active") !== !!this._activeTrip) {
      if (nowActive === "active") this._follow = true;
      this._fetchAndDraw();
      return;
    }

    this._renderLiveStrip();
    try {
      this._drawCar();
    } catch (e) {
      console.error("Mercedes Logbook card: live position error", e);
    }
  }

  _renderLiveStrip() {
    const strip = this.shadowRoot.getElementById("live-strip");
    const [tracker, soc, range] = this._liveSeen;
    const pos = this._carPosition();
    strip.hidden = !pos;
    if (!pos) return;

    // Parked where the last trip ended: since then. Moved since (a short
    // move isn't logged as a trip), and when it parked is unknown.
    const parked = this._live.parked;
    const parkedHere = !this._driving() && parked?.since && parked.lat != null && parked.lon != null
      && _distKm(pos, [parked.lat, parked.lon]) <= LIVE_NEAR_KM;
    this._parkedSince = parkedHere ? Date.parse(parked.since) || null : null;

    let place;
    if (this._driving()) {
      place = this._activeTrip?.start_time
        ? _t("live.drivingSince", { time: _formatTime(this._activeTrip.start_time) }) : _t("driving");
    } else if (tracker.state && !["not_home", "unknown", "unavailable"].includes(tracker.state)) {
      place = this._hass.formatEntityState ? this._hass.formatEntityState(tracker) : tracker.state; // a zone
    } else {
      // Parked away from any zone: the address of the trip that ended here.
      const near = parkedHere && parked.address ? parked
        : this._trips.find(t => t.end_lat != null && t.end_lon != null && t.end_address
          && _distKm(pos, [t.end_lat, t.end_lon]) <= LIVE_NEAR_KM);
      const address = near && (near.address || near.end_address);
      place = address ? _splitAddress(address).street : _t("live.parked");
    }
    this.shadowRoot.getElementById("live-place").textContent = place;

    const shown = st => st && !["unknown", "unavailable"].includes(st.state);
    const fmt = st => (this._hass.formatEntityState
      ? this._hass.formatEntityState(st)
      : `${st.state} ${st.attributes?.unit_of_measurement || ""}`.trim());
    const meta = this.shadowRoot.getElementById("live-meta");
    meta.replaceChildren();
    if (shown(soc)) meta.append(Object.assign(document.createElement("b"), { textContent: fmt(soc) }));
    if (shown(range)) meta.append(`${shown(soc) ? " · " : ""}${fmt(range)}`);
    this._renderLiveAgo();
  }

  _renderLiveAgo() {
    const el = this.shadowRoot && this.shadowRoot.getElementById("live-ago");
    const tracker = this._liveSeen[0];
    if (!el || !tracker?.last_updated) return;
    const ago = _ago(new Date(tracker.last_updated).getTime());
    el.textContent = this._parkedSince
      ? `${_t("live.parkedFor", { time: _duration(Date.now() - this._parkedSince) })} · ${_t("live.updatedLower", { ago })}`
      : _t("live.updated", { ago });
  }

  _drawCar() {
    const L = this._L, map = this._map;
    if (!L || !map) return;
    const pos = this._carPosition();
    const btn = this.shadowRoot.getElementById("btn-follow");
    btn.hidden = !pos;
    if (!pos) {
      if (this._carMarker) this._carMarker.remove();
      if (this._carTrail) this._carTrail.remove();
      this._carMarker = this._carTrail = null;
      return;
    }
    const driving = this._driving();
    if (!driving) this._fixAt = null; // the next trip's ring starts from its own first fix

    // The route so far: what the integration logged, then each fix since.
    if (driving) {
      if (!this._carTrail) {
        const accent = getComputedStyle(this.shadowRoot.querySelector(".card")).getPropertyValue("--accent").trim();
        const logged = (this._activeTrip?.waypoints || []).filter(w => w && w.length >= 2).map(w => [w[0], w[1]]);
        this._carTrail = L.polyline(logged, { color: accent || "#03a9f4", weight: 4, opacity: 0.9, interactive: false }).addTo(map);
      }
      const pts = this._carTrail.getLatLngs(), last = pts[pts.length - 1];
      if (!last || last.lat !== pos[0] || last.lng !== pos[1]) this._carTrail.addLatLng(pos);
    } else if (this._carTrail) {
      this._carTrail.remove();
      this._carTrail = null;
    }

    let from = null;
    if (!this._carMarker) {
      this._carMarker = L.marker(pos, {
        icon: L.divIcon({
          className: "mt-car", iconSize: [28, 28], iconAnchor: [14, 14],
          html: `<span class="halo"></span>
            <svg class="ring" viewBox="0 0 42 42"><circle class="track" cx="21" cy="21" r="18"/><circle class="fill" cx="21" cy="21" r="18"/></svg>
            <span class="body"><svg class="arrow" viewBox="0 0 24 24"><path d="M12 2 4.5 20.3l.7.7L12 18l6.8 3 .7-.7z"/></svg><svg class="parked" viewBox="0 0 24 24"><path d="M6.2 6.5A2 2 0 0 1 8 5.3h8a2 2 0 0 1 1.8 1.2L19.6 11H4.4zM3 12.5A1.5 1.5 0 0 1 4.5 11h15a1.5 1.5 0 0 1 1.5 1.5V18h-1.5v1.5a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1V18H8v1.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V18H3zm3 1.5a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 6 14zm12 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/></svg></span>`,
        }),
        zIndexOffset: 1000, keyboard: false, interactive: false,
      }).addTo(map);
    } else {
      from = this._carMarker.getLatLng();
      this._glideCar(from, pos);
    }
    const el = this._carMarker.getElement();
    if (el) {
      el.classList.toggle("driving", driving);
      const h = Number(this._liveSeen[0]?.attributes?.positionHeading);
      const heading = Number.isFinite(h) ? h : from && (from.lat !== pos[0] || from.lng !== pos[1])
        ? _bearing([from.lat, from.lng], pos) : this._carHeading;
      if (heading != null) {
        this._carHeading = heading;
        el.querySelector(".arrow").style.transform = `rotate(${heading}deg)`;
      }
      if (driving) this._runFixRing(el, from && (from.lat !== pos[0] || from.lng !== pos[1]));
    }

    const following = this._following();
    btn.setAttribute("aria-pressed", String(following));
    btn.querySelector("span").textContent = _t(following ? "live.following" : driving ? "live.follow" : "live.show");
    if (following) {
      const reduce = _reducedMotion();
      if (map.getZoom() < 14) map.setView(pos, 15, { animate: false });
      else map.panTo(pos, { animate: !reduce, duration: LIVE_GLIDE_MS / 1000 });
    }
  }

  // Starts the ring over when a new fix arrives (or on first sight, from the
  // tracker's last update), so it shows how long until the next one.
  _runFixRing(el, moved) {
    const tracker = this._liveSeen[0];
    if (moved || this._fixAt == null) this._fixAt = Date.parse(tracker?.last_updated) || Date.now();
    const fill = el.querySelector(".ring .fill");
    if (!moved && fill.dataset.at === String(this._fixAt)) return; // same fix, ring already running
    fill.dataset.at = String(this._fixAt);
    const elapsed = (Date.now() - this._fixAt) / 1000;
    fill.classList.remove("run", "late");
    fill.style.animationDuration = fill.style.animationDelay = "";
    if (elapsed >= LIVE_FIX_INTERVAL_S) { fill.classList.add("late"); return; }
    void fill.getBoundingClientRect(); // restart the animation from empty
    fill.style.animationDuration = `${LIVE_FIX_INTERVAL_S}s`;
    fill.style.animationDelay = `${-elapsed}s`;
    fill.classList.add("run");
    fill.onanimationend = () => { fill.classList.remove("run"); fill.classList.add("late"); };
  }

  // Slides the marker to the new fix rather than jumping a few hundred
  // metres. Far jumps (a restart, a ferry) and reduced motion just move it.
  _glideCar(from, to) {
    cancelAnimationFrame(this._glideFrame);
    const marker = this._carMarker;
    if (_reducedMotion() || _distKm([from.lat, from.lng], to) > 5) { marker.setLatLng(to); return; }
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / LIVE_GLIDE_MS), e = k * (2 - k);
      marker.setLatLng([from.lat + (to[0] - from.lat) * e, from.lng + (to[1] - from.lng) * e]);
      if (k < 1) this._glideFrame = requestAnimationFrame(step);
    };
    this._glideFrame = requestAnimationFrame(step);
  }

  // The button on the map: brings the car into view, and while it drives
  // keeps it there.
  _showCar() {
    const pos = this._carPosition();
    if (!pos || !this._map) return;
    this._follow = true;
    this._map.setView(pos, Math.max(this._map.getZoom(), 15), { animate: !_reducedMotion() });
    this._updateLive(true);
  }

  getCardSize() { return 8; }
}

// Guarded so a second load of this script (it can arrive through more
// than one path) is a harmless no-op instead of a define() that throws.
function _registerCard() {
  if (!customElements.get("mercedes-trips-card")) {
    customElements.define("mercedes-trips-card", MercedesTripsCard);
  }
}
_registerCard();
// HA's app bundle installs a scoped custom-element registry polyfill that
// REPLACES window.customElements. index.html imports this script in
// parallel with that bundle, and when this one wins the race (a fast
// server, or the service worker's cache) the definition above lands in
// the old registry: HA's get() can't see it and the card shows
// "Configuration error" until a reload that happens to lose the race.
// Register again on whatever registry is current once HA's root element
// exists — by then the polyfill, if any, is in place. The polyfill reuses
// the class already defined natively for the tag, so this is safe.
window.customElements.whenDefined("home-assistant").then(_registerCard);

window.customCards = window.customCards || [];
if (!window.customCards.some(c => c.type === "mercedes-trips-card")) {
  window.customCards.push({
    type: "mercedes-trips-card",
    name: "Mercedes Logbook",
    description: _t("cardDescription"),
    preview: false,
  });
}
