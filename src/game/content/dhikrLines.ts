/**
 * Spoken content for the dhikr mechanic.
 *
 * THE HARD LINE (non-negotiable, see docs/ARABIC-VOICE-SCRIPT.md):
 * - Everything here is spoken in the survivor's own voice, as a frightened man muttering
 *   to himself. Never a produced recitation, never pitch-shifted, chopped or distorted.
 * - The monsters never quote or mock a verse. Their Arabic is ordinary speech made
 *   horrible by voice and delivery; their other language is invented.
 *
 * The strings below are the same lines the script document lists, so the build and the
 * script cannot drift apart.
 */

export interface DhikrLine {
  id: string;
  /** What he actually says, in Arabic. */
  arabic: string;
  /** Latin reading, for the placeholder voice and for the sound designer. */
  latin: string;
  /** Where the line comes from: Quran, dhikr, or ordinary speech. */
  kind: "quran" | "dhikr" | "speech";
  /** Source label shown in the script; empty for ordinary speech. */
  source: string;
}

/**
 * The short set he cycles through while the player holds the dhikr action.
 * Short on purpose: a scared man repeats a few phrases, he does not recite a page.
 */
export const DHIKR_CYCLE: DhikrLine[] = [
  {
    id: "dhikr-istiaadha",
    arabic: "أعوذ بالله من الشيطان الرجيم",
    latin: "a'udhu billahi min ash-shaytan ir-rajim",
    kind: "dhikr",
    source: "استعاذة"
  },
  {
    id: "dhikr-basmala",
    arabic: "بسم الله الرحمن الرحيم",
    latin: "bismillah ir-rahman ir-rahim",
    kind: "quran",
    source: "الفاتحة ١"
  },
  {
    id: "dhikr-ikhlas",
    arabic: "قل هو الله أحد، الله الصمد، لم يلد ولم يولد، ولم يكن له كفوا أحد",
    latin: "qul huwa Allahu ahad, Allahu s-samad, lam yalid wa lam yulad, wa lam yakun lahu kufuwan ahad",
    kind: "quran",
    source: "سورة الإخلاص"
  },
  {
    id: "dhikr-tahlil",
    arabic: "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير",
    latin: "la ilaha illa Allah wahdahu la sharika lah, lahu l-mulku wa lahu l-hamd, wa huwa 'ala kulli shay'in qadir",
    kind: "dhikr",
    source: "تهليل"
  },
  {
    id: "dhikr-hasbi",
    arabic: "حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم",
    latin: "hasbiya Allahu la ilaha illa huwa, 'alayhi tawakkaltu wa huwa rabbu l-'arshi l-'azim",
    kind: "quran",
    source: "التوبة ١٢٩"
  },
  {
    id: "dhikr-istighfar",
    arabic: "أستغفر الله العظيم وأتوب إليه",
    latin: "astaghfirullah al-'azim wa atubu ilayh",
    kind: "dhikr",
    source: "استغفار"
  }
];

export type PlayerBark = "start" | "first-sighting" | "hiding" | "hurt" | "found" | "safe" | "low-health";

/**
 * A spoken line, by id. The id is the file in public/audio/voice and the entry in
 * src/game/content/voice-lines.json, so the text and the performance cannot drift apart.
 */
export interface BarkLine {
  id: string;
  text: string;
}

/** His lines by situation. One is picked at random for each trigger. */
export const PLAYER_BARKS: Record<PlayerBark, BarkLine[]> = {
  start: [
    { id: "bark-start-1", text: "يا رب… يا رب سترك." },
    { id: "bark-start-2", text: "إيه ده… فين الناس؟" },
    { id: "bark-start-3", text: "المستشفى ده مقطوع عن الدنيا… لازم ألاقي مخرج." }
  ],
  "first-sighting": [
    { id: "bark-first-sighting-1", text: "يا رب… ده إيه ده؟" },
    { id: "bark-first-sighting-2", text: "لا حول ولا قوة إلا بالله." },
    { id: "bark-first-sighting-3", text: "مش هبص… أمشي وخلاص، أمشي وخلاص." }
  ],
  hiding: [
    { id: "bark-hiding-1", text: "أنا مش هنا… أنا مش هنا…" },
    { id: "bark-hiding-2", text: "خد نفس… خد نفس بالراحة." },
    { id: "bark-hiding-3", text: "يا رب استرني." }
  ],
  hurt: [
    { id: "bark-hurt-1", text: "آه… يا رب." },
    { id: "bark-hurt-2", text: "لا حول ولا قوة إلا بالله… أنا لسه واقف." },
    { id: "bark-hurt-3", text: "الحمد لله… الحمد لله… لسه فيه روح." }
  ],
  found: [
    { id: "bark-found-1", text: "أيوه… أيوه! الحمد لله." },
    { id: "bark-found-2", text: "المفتاح… المفتاح معايا أخيرًا." },
    { id: "bark-found-3", text: "ده هيفتح الباب… الحمد لله." }
  ],
  safe: [
    { id: "bark-safe-1", text: "الحمد لله… بعد عني." },
    { id: "bark-safe-2", text: "خلاص… خلاص، الحمد لله." },
    { id: "bark-safe-3", text: "يا رب لك الحمد… خد نفس بقى." }
  ],
  "low-health": [
    { id: "bark-low-health-1", text: "أنا مش هموت هنا… مش هموت هنا." },
    { id: "bark-low-health-2", text: "يا رب… شد حيلك، لسه شوية." }
  ]
};

/** He murmurs these while hiding and while the Stalker is searching near him. */
export const WHISPER_BARKS: BarkLine[] = [
  { id: "whisper-1", text: "أنا مش هنا…" },
  { id: "whisper-2", text: "يا رب استرني…" },
  { id: "whisper-3", text: "لا إله إلا الله…" }
];

export interface MonsterLine {
  id: string;
  arabic: string;
  /** Invented tongue only, when the creature has no Arabic. */
  latin: string;
  translation: string;
  delivery: string;
}

export const MONSTER_VOICES: Record<string, { name: string; language: string; lines: MonsterLine[] }> = {
  stalker: {
    name: "الوحش",
    language: "اللسان المكسور + عربي مكسور",
    lines: [
      { id: "stalker-1", arabic: "سَكِين… سَكِين…", latin: "sakeen… sakeen…", translation: "الفريسة الهادية", delivery: "همس بطيء، حنجرة مبلولة، بلا أي انفعال" },
      { id: "stalker-2", arabic: "خَزْوَلَك…", latin: "khazwal-ak…", translation: "جوعك", delivery: "زفير طويل قبل الكلمة، ثم سحبها" },
      { id: "stalker-3", arabic: "أنت… أنت اللي… فاضل.", latin: "", translation: "عربي مكسور", delivery: "كلمات متقطعة، كل كلمة على نَفَس" }
    ]
  },
  crawler: {
    name: "الزاحف",
    language: "عربي طفولي مكرر",
    lines: [
      { id: "crawler-1", arabic: "فوق… أنا فوق… مش تحت.", latin: "", translation: "من السقف", delivery: "طبقة عالية يابسة، سريعة، تنتهي بطقّة" },
      { id: "crawler-2", arabic: "بتنفس… بتنفس… سامعك.", latin: "", translation: "يسمع النفس", delivery: "قريب جدًا من الأذن اليمنى" }
    ]
  },
  presence: {
    name: "الحاضر",
    language: "اللسان المكسور فقط",
    lines: [
      { id: "presence-1", arabic: "سَمْخَر… نَغْثُور… أُوبَال.", latin: "samkhar… naghthuur… uubaal.", translation: "الظلام… الدم… الباب", delivery: "ثلاث طبقات في نفس اللحظة، بلا تنفّس" }
    ]
  },
  nurse: {
    name: "الممرضة",
    language: "عربي إكلينيكي مقتضب",
    lines: [
      { id: "nurse-1", arabic: "الجرعة… الجرعة فاتت.", latin: "", translation: "لغة عمل", delivery: "مسطّح، بلا نَفَس، نهاية الجملة مقطوعة" },
      { id: "nurse-2", arabic: "صوتك… صوتك عالي.", latin: "", translation: "تسمع الحركة", delivery: "نفس المستوى، أقرب خطوة" }
    ]
  },
  patient: {
    name: "المريض",
    language: "عربي هادئ معتذر",
    lines: [
      { id: "patient-1", arabic: "أنا آسف… أنا آسف… مكانش قصدي.", latin: "", translation: "اعتذار", delivery: "ناعم، مبلول، يتلاشى في الآخر" },
      { id: "patient-2", arabic: "مش عايز أمسكك… بس مش قادر أقف.", latin: "", translation: "لا يقدر يتوقف", delivery: "نَفَس قصير بين كل مقطعين" }
    ]
  },
  warden: {
    name: "الغفير",
    language: "عربي إداري + اللسان المكسور",
    lines: [
      { id: "warden-1", arabic: "التصريح… التصريح لو سمحت.", latin: "", translation: "بيروقراطية", delivery: "معدني، بطيء، كإعلان تالف" },
      { id: "warden-2", arabic: "المنطقة دي… مقفولة.", latin: "", translation: "إغلاق", delivery: "بنفس النبرة، بلا تهديد صريح" }
    ]
  }
};
