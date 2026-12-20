/**
 * Offline English-to-Bengali phonetic transliteration (Avro-inspired).
 * Zero external dependencies — works completely offline inside the APK.
 */

const COMMON_WORDS: Record<string, string> = {
  // Common worker names & surnames
  tapos: 'তাপস',
  taposh: 'তাপস',
  tapash: 'তাপস',
  rahim: 'রহিম',
  rohim: 'রহিম',
  karim: 'করিম',
  korim: 'করিম',
  salim: 'সেলিম',
  selim: 'সেলিম',
  salma: 'সালমা',
  halim: 'হালিম',
  khalil: 'খলিল',
  jalil: 'জলিল',
  hasan: 'হাসান',
  hassan: 'হাসান',
  hosen: 'হোসেন',
  hossain: 'হোসেন',
  husain: 'হোসেন',
  habib: 'হাবিব',
  kabir: 'কবির',
  kobir: 'কবির',
  kamal: 'কামাল',
  jamal: 'জামাল',
  alam: 'আলম',
  ali: 'আলী',
  islam: 'ইসলাম',
  uddin: 'উদ্দিন',
  ahmed: 'আহমেদ',
  ahmad: 'আহমদ',
  rahman: 'রহমান',
  rohaman: 'রহমান',
  mia: 'মিয়া',
  miya: 'মিয়া',
  miah: 'মিয়া',
  sheikh: 'শেখ',
  sekh: 'শেখ',
  sk: 'শেখ',
  molla: 'মোল্লা',
  mondol: 'মন্ডল',
  mondal: 'মন্ডল',
  sardar: 'সর্দার',
  sarder: 'সর্দার',
  biswas: 'বিশ্বাস',
  bishwas: 'বিশ্বাস',
  roy: 'রায়',
  ray: 'রায়',
  das: 'দাস',
  dash: 'দাস',
  paul: 'পাল',
  pal: 'পাল',
  ghosh: 'ঘোষ',
  saha: 'সাহা',
  deb: 'দেব',
  nath: 'নাথ',
  barman: 'বর্মন',
  borman: 'বর্মন',
  vishnu: 'বিষ্ণু',
  bishnu: 'বিষ্ণু',
  bishno: 'বিষ্ণু',
  krishna: 'কৃষ্ণ',
  krishno: 'কৃষ্ণ',
  gopal: 'গোপাল',
  hari: 'হরি',
  hori: 'হরি',
  ram: 'রাম',
  shyam: 'শ্যাম',
  sanjay: 'সঞ্জয়',
  sonjoy: 'সঞ্জয়',
  bijoy: 'বিজয়',
  sujoy: 'সুজয়',
  ajoy: 'অজয়',
  raju: 'রাজু',
  raja: 'রাজা',
  rabbi: 'রাব্বি',
  roni: 'রনি',
  rony: 'রনি',
  sumon: 'সুমন',
  shumon: 'সুমন',
  sujon: 'সুজন',
  shujon: 'সুজন',
  liton: 'লিটন',
  milon: 'মিলন',
  ripom: 'রিপন',
  ripon: 'রিপন',
  shipon: 'শিপন',
  shapan: 'স্বপন',
  swapon: 'স্বপন',
  tapan: 'তপন',
  topon: 'তপন',
  utpal: 'উৎপল',
  utpol: 'উৎপল',
  dipok: 'দীপক',
  dipak: 'দীপক',
  ashok: 'অশোক',
  oshok: 'অশোক',
  alok: 'অলোক',
  babul: 'বাবুল',
  bablu: 'বাবলু',
  abul: 'আবুল',
  abdul: 'আব্দুল',
  abdullah: 'আব্দুল্লাহ',
  anis: 'আনিস',
  anisul: 'আনিসুল',
  arif: 'আরিফ',
  ariful: 'আরিফুল',
  ashik: 'আশিক',
  aslam: 'আসলাম',
  aziz: 'আজিজ',
  badal: 'বাদল',
  badol: 'বাদল',
  baki: 'বাকি',
  bellal: 'বেলাল',
  belal: 'বেলাল',
  biplob: 'বিপ্লব',
  chand: 'চাঁদ',
  chandan: 'চন্দন',
  delwar: 'দেলোয়ার',
  delowar: 'দেলোয়ার',
  dulal: 'দুলাল',
  emran: 'ইমরান',
  imran: 'ইমরান',
  enamul: 'এনামুল',
  faruk: 'ফারুক',
  firoz: 'ফিরোজ',
  firoj: 'ফিরোজ',
  forhad: 'ফরহাদ',
  farhad: 'ফরহাদ',
  gafur: 'গফুর',
  ganesh: 'গণেশ',
  gonesh: 'গণেশ',
  hakim: 'হাকিম',
  hanif: 'হানিফ',
  harun: 'হারুন',
  helal: 'হেলাল',
  ibrahim: 'ইব্রাহিম',
  idris: 'ইদ্রিস',
  ikbal: 'ইকবাল',
  iqbal: 'ইকবাল',
  ismail: 'ইসমাইল',
  jafar: 'জাফর',
  jahangir: 'জাহাঙ্গীর',
  jakir: 'জাকির',
  zakir: 'জাকির',
  jashim: 'জসিম',
  josim: 'জসিম',
  jewel: 'জুয়েল',
  jibon: 'জীবন',
  jiban: 'জীবন',
  jony: 'জনি',
  jubayer: 'জুবায়ের',
  kader: 'কাদের',
  kalam: 'কালাম',
  kalim: 'কলিম',
  kalu: 'কালু',
  kawsar: 'কাওসার',
  khairul: 'খাইরুল',
  khalek: 'খালেক',
  kiron: 'কিরণ',
  khokon: 'খোকন',
  kobirul: 'কবিরুল',
  kuddus: 'কুদ্দুস',
  latif: 'লতিফ',
  lokman: 'লোকমান',
  mahbub: 'মাহবুব',
  mahmud: 'মাহমুদ',
  majid: 'মজিদ',
  malek: 'মালেক',
  mamun: 'মামুন',
  manik: 'মানিক',
  mannan: 'মান্নান',
  masud: 'মাসুদ',
  matin: 'মতিন',
  mehedi: 'মেহেদী',
  mizan: 'মিজান',
  mizanur: 'মিজানুর',
  mokbul: 'মকবুল',
  momin: 'মমিন',
  monir: 'মনির',
  monirul: 'মনিরুল',
  moslem: 'মোসলেম',
  mostafa: 'মোস্তফা',
  mustafa: 'মুস্তফা',
  moti: 'মতি',
  motiur: 'মতিউর',
  mukul: 'মুকুল',
  murad: 'মুরাদ',
  nabi: 'নবী',
  naim: 'নাঈম',
  nayeem: 'নাঈম',
  nasim: 'নাসিম',
  nasir: 'নাসির',
  nazmul: 'নাজমুল',
  nazrul: 'নজরুল',
  nizam: 'নিজাম',
  noyon: 'নয়ন',
  nur: 'নূর',
  nuru: 'নুরু',
  nurul: 'নুরুল',
  omar: 'ওমর',
  osman: 'ওসমান',
  pabel: 'পাবেল',
  pappu: 'পাপ্পু',
  parvez: 'পারভেজ',
  parvej: 'পারভেজ',
  pintu: 'পিন্টু',
  polash: 'পলাশ',
  palash: 'পলাশ',
  rafik: 'রফিক',
  rafiq: 'রফিক',
  rafiqul: 'রফিকুল',
  rahul: 'রাহুল',
  rakib: 'রাকিব',
  rakibul: 'রাকিবুল',
  rasel: 'রাসেল',
  rashed: 'রাশেদ',
  ratan: 'রতন',
  roton: 'রতন',
  razzak: 'রাজ্জাক',
  reza: 'রেজা',
  rezaul: 'রেজাউল',
  robi: 'রবি',
  robiul: 'রবিউল',
  robin: 'রবিন',
  rokib: 'রকিব',
  romjan: 'রমজান',
  rubel: 'রুবেল',
  ruhul: 'রুহুল',
  sabuj: 'সবুজ',
  sojib: 'সজীব',
  sajib: 'সজীব',
  sadek: 'সাদেক',
  sadik: 'সাদিক',
  sagar: 'সাগর',
  sagor: 'সাগর',
  saiful: 'সাইফুল',
  saif: 'সাইফ',
  sajjad: 'সাজ্জাদ',
  salam: 'সালাম',
  samad: 'সামাদ',
  sami: 'সামি',
  samim: 'শামীম',
  shamim: 'শামীম',
  sanwar: 'সানোয়ার',
  sattar: 'সাত্তার',
  sazzad: 'সাজ্জাদ',
  shafik: 'শফিক',
  shafiq: 'শফিক',
  shafiqul: 'শফিকুল',
  shah: 'শাহ',
  shahin: 'শাহীন',
  shahid: 'শহীদ',
  shahidul: 'শহীদুল',
  shakil: 'শাকিল',
  sharif: 'শরীফ',
  shorif: 'শরীফ',
  shaon: 'শাওন',
  shohan: 'সোহান',
  shuvo: 'শুভ',
  sohel: 'সোহেল',
  solaiman: 'সোলায়মান',
  sona: 'সোনা',
  sourov: 'সৌরভ',
  sowrov: 'সৌরভ',
  subrata: 'সুব্রত',
  subhash: 'সুভাষ',
  sudhir: 'সুধীর',
  suhail: 'সোহেল',
  sukumar: 'সুকুমার',
  sultan: 'সুলতান',
  sunil: 'সুনীল',
  suruj: 'সুরুজ',
  tajul: 'তাজুল',
  tanim: 'তানিম',
  tanvir: 'তানভীর',
  tarek: 'তারেক',
  tarik: 'তারিক',
  tarikul: 'তারিকুল',
  tohid: 'তৌহিদ',
  tuhin: 'তুহিন',
  tushar: 'তুষার',
  ujjal: 'উজ্জ্বল',
  uttam: 'উত্তম',
  wahid: 'ওয়াহিদ',
  yakub: 'ইয়াকুব',
  yasin: 'ইয়াসিন',
  yeasin: 'ইয়াসিন',
  younus: 'ইউনুস',
  yusuf: 'ইউসুফ',
  zahid: 'জাহিদ',
  zahidul: 'জাহিদুল',
  zaman: 'জামান',
  zahir: 'জহির',
  zillur: 'জিল্লুর',
  // Common brick kiln / ledger words
  bangla: 'বাংলা',
  bhatta: 'ভাটা',
  bhata: 'ভাটা',
  itbhata: 'ইটভাটা',
  it: 'ইট',
  eet: 'ইট',
  brick: 'ইট',
  hisab: 'হিসাব',
  hishab: 'হিসাব',
  taka: 'টাকা',
  tk: 'টাকা',
  ogrim: 'অগ্রিম',
  agrim: 'অগ্রিম',
  advance: 'অগ্রিম',
  paid: 'পরিশোধ',
  porishodh: 'পরিশোধ',
  minus: 'মাইনাস',
  korton: 'কর্তন',
  note: 'নোট',
  sromik: 'শ্রমিক',
  shromik: 'শ্রমিক',
  sordar: 'সর্দার',
  malik: 'মালিক',
  kajer: 'কাজের',
  kaj: 'কাজ',
  gram: 'গ্রাম',
  basa: 'বাসা',
  basha: 'বাসা',
  bari: 'বাড়ি',
  para: 'পাড়া',
  bazar: 'বাজার',
  thana: 'থানা',
  zila: 'জেলা',
  jela: 'জেলা',
  road: 'রোড',
  post: 'পোস্ট',
  line: 'লাইন',
  math: 'মাঠ',
  khola: 'খোলা',
  kacha: 'কাঁচা',
  paka: 'পাকা',
  mati: 'মাটি',
  balu: 'বালু',
  gadi: 'গাড়ি',
  gari: 'গাড়ি',
  driver: 'ড্রাইভার',
  mistri: 'মিস্ত্রি',
  jogali: 'জোগালি',
  load: 'লোড',
  unload: 'আনলোড',
  chakka: 'চাক্কা',
  plate: 'প্লেট',
  nam: 'নাম',
  diner: 'দিনের',
  din: 'দিন',
  ajker: 'আজকের',
  aj: 'আজ',
  kal: 'কাল',
  kalker: 'কালকের',
  mas: 'মাস',
  maser: 'মাসের',
  soptaho: 'সপ্তাহ',
  shoptaho: 'সপ্তাহ',
  mot: 'মোট',
  moot: 'মোট',
  hazar: 'হাজার',
  hajar: 'হাজার',
  dor: 'দর',
  rate: 'রেট',
  sheet: 'শিট',
  khata: 'খাতা',
  list: 'লিস্ট',
  number: 'নম্বর',
  numbar: 'নম্বর',
  phone: 'ফোন',
  cash: 'নগদ',
  nogod: 'নগদ',
  nagad: 'নগদ',
  bikash: 'বিকাশ',
  bkash: 'বিকাশ',
  roket: 'রকেট',
  rocket: 'রকেট',
  bank: 'ব্যাংক',
  dhaka: 'ঢাকা',
  chattogram: 'চট্টগ্রাম',
  rajshahi: 'রাজশাহী',
  khulna: 'খুলনা',
  barisal: 'বরিশাল',
  sylhet: 'সিলেট',
  rangpur: 'রংপুর',
  mymensingh: 'ময়মনসিংহ',
  comilla: 'কুমিল্লা',
  cumilla: 'কুমিল্লা',
  bogura: 'বগুড়া',
  bogra: 'বগুড়া',
  jessore: 'যশোর',
  jashore: 'যশোর',
  dinajpur: 'দিনাজপুর',
  pabna: 'পাবনা',
  kushtia: 'কুষ্টিয়া',
  faridpur: 'ফরিদপুর',
  tangail: 'টাঙ্গাইল',
  gazipur: 'গাজীপুর',
  narayanganj: 'নারায়ণগঞ্জ',
  narsingdi: 'নরসিংদী',
  noakhali: 'নোয়াখালী',
  feni: 'ফেনী',
  brahmanbaria: 'ব্রাহ্মণবাড়িয়া',
  jamalpur: 'জামালপুর',
  sherpur: 'শেরপুর',
  netrokona: 'নেত্রকোনা',
  kishoreganj: 'কিশোরগঞ্জ',
  manikganj: 'মানিকগঞ্জ',
  munshiganj: 'মুন্সিগঞ্জ',
  gopalganj: 'গোপালগঞ্জ',
  madaripur: 'মাদারীপুর',
  shariatpur: 'শরীয়তপুর',
  rajbari: 'রাজবাড়ী',
  sirajganj: 'সিরাজগঞ্জ',
  natore: 'নাটোর',
  naogaon: 'নওগাঁ',
  chapainawabganj: 'চাঁপাইনবাবগঞ্জ',
  joypurhat: 'জয়পুরহাট',
  gaibandha: 'গাইবান্ধা',
  kurigram: 'কুড়িগ্রাম',
  lalmonirhat: 'লালমনিরহাট',
  nilphamari: 'নীলফামারী',
  panchagarh: 'পঞ্চগড়',
  thakurgaon: 'ঠাকুরগাঁও',
  satkhira: 'সাতক্ষীরা',
  bagerhat: 'বাগেরহাট',
  narail: 'নড়াইল',
  magura: 'মাগুরা',
  jhenaidah: 'ঝিনাইদহ',
  chuadanga: 'চুয়াডাঙ্গা',
  meherpur: 'মেহেরপুর',
  bhola: 'ভোলা',
  patuakhali: 'পটুয়াখালী',
  barguna: 'বরগুনা',
  pirojpur: 'পিরোজপুর',
  jhalokati: 'ঝালকাঠি',
  sunamganj: 'সুনামগঞ্জ',
  habiganj: 'হবিগঞ্জ',
  moulvibazar: 'মৌলভীবাজার',
  coxsbazar: 'কক্সবাজার',
  chandpur: 'চাঁদপুর',
  lakshmipur: 'লক্ষ্মীপুর',
};

const VOWELS: Array<{ en: string; ind: string; kar: string }> = [
  { en: 'oi', ind: 'ঐ', kar: 'ৈ' },
  { en: 'ou', ind: 'ঔ', kar: 'ৌ' },
  { en: 'ee', ind: 'ঈ', kar: 'ী' },
  { en: 'ii', ind: 'ঈ', kar: 'ী' },
  { en: 'oo', ind: 'উ', kar: 'ু' },
  { en: 'uu', ind: 'ঊ', kar: 'ূ' },
  { en: 'aa', ind: 'আ', kar: 'া' },
  { en: 'ae', ind: 'এ', kar: 'ে' },
  { en: 'a', ind: 'আ', kar: 'া' },
  { en: 'i', ind: 'ই', kar: 'ি' },
  { en: 'e', ind: 'এ', kar: 'ে' },
  { en: 'o', ind: 'ও', kar: '' },
  { en: 'u', ind: 'উ', kar: 'ু' },
];

const CONSONANTS: Array<{ en: string; bn: string }> = [
  { en: 'kh', bn: 'খ' },
  { en: 'gh', bn: 'ঘ' },
  { en: 'ng', bn: 'ং' },
  { en: 'ch', bn: 'চ' },
  { en: 'jh', bn: 'ঝ' },
  { en: 'sh', bn: 'শ' },
  { en: 'th', bn: 'থ' },
  { en: 'dh', bn: 'ধ' },
  { en: 'ph', bn: 'ফ' },
  { en: 'bh', bn: 'ভ' },
  { en: 'rh', bn: 'ঢ়' },
  { en: 'rr', bn: 'ড়' },
  { en: 'tt', bn: 'ত্ত' },
  { en: 'kk', bn: 'ক্ক' },
  { en: 'nn', bn: 'ন্ন' },
  { en: 'mm', bn: 'ম্ম' },
  { en: 'll', bn: 'ল্ল' },
  { en: 'dd', bn: 'দ্দ' },
  { en: 'bb', bn: 'ব্ব' },
  { en: 'pp', bn: 'প্প' },
  { en: 'ss', bn: 'স' },
  { en: 'zz', bn: 'জ' },
  { en: 'k', bn: 'ক' },
  { en: 'g', bn: 'গ' },
  { en: 'c', bn: 'চ' },
  { en: 'j', bn: 'জ' },
  { en: 't', bn: 'ত' },
  { en: 'd', bn: 'দ' },
  { en: 'n', bn: 'ন' },
  { en: 'p', bn: 'প' },
  { en: 'f', bn: 'ফ' },
  { en: 'b', bn: 'ব' },
  { en: 'v', bn: 'ভ' },
  { en: 'm', bn: 'ম' },
  { en: 'y', bn: 'য়' },
  { en: 'r', bn: 'র' },
  { en: 'l', bn: 'ল' },
  { en: 's', bn: 'স' },
  { en: 'h', bn: 'হ' },
  { en: 'w', bn: 'ও' },
  { en: 'z', bn: 'জ' },
  { en: 'x', bn: 'ক্স' },
  { en: 'q', bn: 'ক' },
];

const BN_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

export function hasLatinLetters(text: string): boolean {
  return /[a-zA-Z]/.test(text);
}

export function extractTrailingLatinWord(text: string): string {
  const match = text.match(/([a-zA-Z]+)$/);
  return match ? match[1] : '';
}

function matchConsonant(lower: string, i: number): { en: string; bn: string } | null {
  for (const item of CONSONANTS) {
    if (lower.startsWith(item.en, i)) return item;
  }
  return null;
}

function matchVowel(lower: string, i: number): { en: string; ind: string; kar: string } | null {
  for (const item of VOWELS) {
    if (lower.startsWith(item.en, i)) return item;
  }
  return null;
}

/**
 * Transliterates a single English word into Bengali script.
 * Non-Latin characters pass through untouched.
 */
export function transliterateWordToBengali(word: string, convertDigits = false): string {
  if (!word) return '';
  if (!/[a-zA-Z]/.test(word)) {
    return convertDigits ? word.replace(/[0-9]/g, (d) => BN_DIGITS[d] || d) : word;
  }

  const lower = word.toLowerCase();

  // Exact match in dictionary for natural Bangladeshi/Indian spelling
  const dictHit = COMMON_WORDS[lower];
  if (dictHit) return dictHit;

  // Handle uppercase-sensitive Avro hints for retroflex consonants
  let out = '';
  let i = 0;
  let afterConsonant = false;
  let isStart = true;

  while (i < word.length) {
    const rawCh = word[i];

    // Special uppercase retroflex letters (common Avro convention: T=ট, D=ড, N=ণ, S=ষ, R=ড়)
    if (rawCh === 'T' && !word.startsWith('TH', i)) {
      out += 'ট';
      afterConsonant = true;
      isStart = false;
      i += 1;
      continue;
    }
    if (rawCh === 'D' && !word.startsWith('DH', i)) {
      out += 'ড';
      afterConsonant = true;
      isStart = false;
      i += 1;
      continue;
    }
    if (rawCh === 'N') {
      out += 'ণ';
      afterConsonant = true;
      isStart = false;
      i += 1;
      continue;
    }
    if (rawCh === 'S') {
      out += 'ষ';
      afterConsonant = true;
      isStart = false;
      i += 1;
      continue;
    }
    if (rawCh === 'R') {
      out += 'ড়';
      afterConsonant = true;
      isStart = false;
      i += 1;
      continue;
    }

    // Handle 'chh' => ছ
    if (lower.startsWith('chh', i)) {
      out += 'ছ';
      afterConsonant = true;
      isStart = false;
      i += 3;
      continue;
    }

    // Handle 'ksh' / 'kh' / 'ngk' / etc.
    if (lower.startsWith('ksh', i)) {
      out += 'ক্ষ';
      afterConsonant = true;
      isStart = false;
      i += 3;
      continue;
    }

    // Handle trailing 'a' / 'o' nicely
    const v = matchVowel(lower, i);
    if (v) {
      if (afterConsonant) {
        if (v.en === 'a') {
          out += 'া';
        } else if (v.en === 'o') {
          // Inherent vowel in Bengali; add ো only when explicitly ending word after short consonant if needed
          const remaining = lower.slice(i + 1);
          if (remaining.length === 0 && out.length <= 1) {
            out += 'ো';
          }
        } else {
          out += v.kar;
        }
      } else {
        if (isStart && v.en === 'a') {
          // At start of word, 'a' often represents অ or আ; use আ for clarity (user sees suggestions too)
          out += 'আ';
        } else {
          out += v.ind;
        }
      }
      afterConsonant = false;
      isStart = false;
      i += v.en.length;
      continue;
    }

    const c = matchConsonant(lower, i);
    if (c) {
      // Handle 'ng' before vowel or end
      if (c.en === 'ng') {
        out += 'ং';
        afterConsonant = false;
        isStart = false;
        i += 2;
        continue;
      }
      out += c.bn;
      afterConsonant = true;
      isStart = false;
      i += c.en.length;
      continue;
    }

    if (convertDigits && BN_DIGITS[rawCh]) {
      out += BN_DIGITS[rawCh];
    } else {
      out += rawCh;
    }
    afterConsonant = false;
    isStart = true;
    i += 1;
  }

  return out;
}

/**
 * Transliterates a full phrase (multiple words separated by whitespace/punctuation).
 * Preserves existing Bengali text and punctuation verbatim.
 */
export function transliterateTextToBengali(text: string, convertDigits = false): string {
  if (!text) return '';
  return text.replace(/[a-zA-Z]+/g, (word) => transliterateWordToBengali(word, convertDigits));
}

/**
 * Returns 1–4 helpful Bengali phonetic suggestions for a Latin word,
 * e.g. "tapos" => ["তাপস"], "am" => ["আম", "অম"], "hasan" => ["হাসান"].
 */
export function getBengaliSuggestions(latinWord: string): string[] {
  const clean = latinWord.trim();
  if (!clean || !/[a-zA-Z]/.test(clean)) return [];

  const lower = clean.toLowerCase();
  const primary = transliterateWordToBengali(clean);
  const results = new Set<string>([primary]);

  // Offer alternate vowel starting with অ when word starts with 'a'/'o'
  if (lower.startsWith('o') && primary.startsWith('ও')) {
    results.add(`অ${primary.slice(1)}`);
  } else if (lower.startsWith('a') && primary.startsWith('আ')) {
    results.add(`অ${primary.slice(1)}`);
  }

  // Offer alternate স <-> শ for 's'/'sh'
  if (primary.includes('স')) {
    results.add(primary.replace('স', 'শ'));
  } else if (primary.includes('শ')) {
    results.add(primary.replace('শ', 'স'));
  }

  // Offer alternate ো for final inherent vowel
  if (lower.endsWith('o') && !primary.endsWith('ো') && !primary.endsWith('ও')) {
    results.add(`${primary}ো`);
  }

  // Offer matching common dictionary names starting with the typed prefix
  if (lower.length >= 2) {
    for (const [key, bn] of Object.entries(COMMON_WORDS)) {
      if (results.size >= 5) break;
      if (key.startsWith(lower)) {
        results.add(bn);
      }
    }
  }

  return Array.from(results).slice(0, 5);
}

/**
 * Replaces the trailing Latin word in a full input value with the chosen Bengali word.
 */
export function replaceTrailingLatinWord(fullValue: string, bengaliWord: string): string {
  return fullValue.replace(/[a-zA-Z]+$/, bengaliWord);
}

/**
 * Converts only completed Latin words (followed by whitespace) into Bengali,
 * leaving the word currently being typed untouched if desired.
 */
export function convertCompletedLatinWords(fullValue: string): string {
  return fullValue.replace(/([a-zA-Z]+)(\s+)/g, (_m, word: string, space: string) => {
    return `${transliterateWordToBengali(word)}${space}`;
  });
}
