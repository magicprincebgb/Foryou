export type LanguageRegion =
  | "Global"
  | "South Asia"
  | "East Asia"
  | "Southeast Asia"
  | "Europe"
  | "Middle East"
  | "Africa"
  | "Pacific";

export interface LanguagePhrase {
  /** Stable lowercase slug identifier */
  id: string;
  /** Display name of the language */
  name: string;
  /** ISO 639-1 / BCP-47 short code */
  code: string;
  /** Geographic region for filtering */
  region: LanguageRegion;
  /** "I Love You" phrase written strictly in English/Latin alphabet (transliterated where needed) */
  phrase: string;
}

export type TextMode = "language" | "custom" | "mix";

export interface TextSourceConfig {
  mode: TextMode;
  /** Used when mode === "language" */
  languageId?: string;
  /** Used when mode === "custom" */
  customText?: string;
  /** Used when mode === "mix"; empty/undefined falls back to DEFAULT_MIX_LANGUAGE_IDS */
  mixLanguageIds?: string[];
  /** Whether mix mode shuffles the selected phrases before cycling */
  shuffleMix?: boolean;
  /** Optional deterministic seed when shuffleMix is true */
  mixSeed?: number;
}

/**
 * Curated library of 40 "I Love You" phrases from around the world,
 * all written in the English/Latin alphabet (transliterated where needed).
 */
export const LANGUAGES: readonly LanguagePhrase[] = [
  { id: "english", name: "English", code: "en", region: "Global", phrase: "I LOVE YOU" },
  { id: "bengali", name: "Bengali", code: "bn", region: "South Asia", phrase: "AMI TOMAKE BHALOBASHI" },
  { id: "hindi", name: "Hindi", code: "hi", region: "South Asia", phrase: "MAIN TUMSE PYAR KARTA HOON" },
  { id: "japanese", name: "Japanese", code: "ja", region: "East Asia", phrase: "AISHITERU" },
  { id: "korean", name: "Korean", code: "ko", region: "East Asia", phrase: "SARANGHAE" },
  { id: "french", name: "French", code: "fr", region: "Europe", phrase: "JE T'AIME" },
  { id: "spanish", name: "Spanish", code: "es", region: "Europe", phrase: "TE AMO" },
  { id: "arabic", name: "Arabic", code: "ar", region: "Middle East", phrase: "ANA BEHEBAK" },
  { id: "italian", name: "Italian", code: "it", region: "Europe", phrase: "TI AMO" },
  { id: "german", name: "German", code: "de", region: "Europe", phrase: "ICH LIEBE DICH" },
  { id: "russian", name: "Russian", code: "ru", region: "Europe", phrase: "YA TEBYA LYUBLYU" },
  { id: "mandarin", name: "Mandarin", code: "zh", region: "East Asia", phrase: "WO AI NI" },
  { id: "turkish", name: "Turkish", code: "tr", region: "Middle East", phrase: "SENI SEVIYORUM" },
  { id: "urdu", name: "Urdu", code: "ur", region: "South Asia", phrase: "MUJHE TUMSE MOHABBAT HAI" },
  { id: "portuguese", name: "Portuguese", code: "pt", region: "Europe", phrase: "EU TE AMO" },
  { id: "greek", name: "Greek", code: "el", region: "Europe", phrase: "S'AGAPO" },
  { id: "dutch", name: "Dutch", code: "nl", region: "Europe", phrase: "IK HOU VAN JOU" },
  { id: "swedish", name: "Swedish", code: "sv", region: "Europe", phrase: "JAG ALSKAR DIG" },
  { id: "norwegian", name: "Norwegian", code: "no", region: "Europe", phrase: "JEG ELSKER DEG" },
  { id: "danish", name: "Danish", code: "da", region: "Europe", phrase: "JEG ELSKER DIG" },
  { id: "finnish", name: "Finnish", code: "fi", region: "Europe", phrase: "MINA RAKASTAN SINUA" },
  { id: "polish", name: "Polish", code: "pl", region: "Europe", phrase: "KOCHAM CIE" },
  { id: "ukrainian", name: "Ukrainian", code: "uk", region: "Europe", phrase: "YA TEBE KOKHAYU" },
  { id: "czech", name: "Czech", code: "cs", region: "Europe", phrase: "MILUJI TE" },
  { id: "romanian", name: "Romanian", code: "ro", region: "Europe", phrase: "TE IUBESC" },
  { id: "hungarian", name: "Hungarian", code: "hu", region: "Europe", phrase: "SZERETLEK" },
  { id: "irish", name: "Irish", code: "ga", region: "Europe", phrase: "TA GRA AGAM DUIT" },
  { id: "welsh", name: "Welsh", code: "cy", region: "Europe", phrase: "RWI'N DY GARU DI" },
  { id: "latin", name: "Latin", code: "la", region: "Europe", phrase: "EGO TE AMO" },
  { id: "persian", name: "Persian", code: "fa", region: "Middle East", phrase: "DOOSET DARAM" },
  { id: "hebrew", name: "Hebrew", code: "he", region: "Middle East", phrase: "ANI OHEV OTACH" },
  { id: "swahili", name: "Swahili", code: "sw", region: "Africa", phrase: "NAKUPENDA" },
  { id: "thai", name: "Thai", code: "th", region: "Southeast Asia", phrase: "CHAN RAK KHUN" },
  { id: "vietnamese", name: "Vietnamese", code: "vi", region: "Southeast Asia", phrase: "ANH YEU EM" },
  { id: "indonesian", name: "Indonesian", code: "id", region: "Southeast Asia", phrase: "AKU CINTA KAMU" },
  { id: "malay", name: "Malay", code: "ms", region: "Southeast Asia", phrase: "SAYA CINTA KAMU" },
  { id: "tagalog", name: "Tagalog", code: "tl", region: "Southeast Asia", phrase: "MAHAL KITA" },
  { id: "tamil", name: "Tamil", code: "ta", region: "South Asia", phrase: "NAAN UNNAI KADHALIKKIREN" },
  { id: "telugu", name: "Telugu", code: "te", region: "South Asia", phrase: "NENU NINNU PREMISTUNNANU" },
  { id: "hawaiian", name: "Hawaiian", code: "haw", region: "Pacific", phrase: "ALOHA WAU IA OE" },
] as const;

export const LANGUAGE_BY_ID: ReadonlyMap<string, LanguagePhrase> = new Map(
  LANGUAGES.map((lang) => [lang.id, lang]),
);

export const DEFAULT_LANGUAGE_ID = "english";

export const ALL_LANGUAGE_IDS: readonly string[] = LANGUAGES.map((lang) => lang.id);

export const TOP_MIX_LANGUAGE_IDS: readonly string[] = [
  "english",
  "bengali",
  "korean",
  "japanese",
  "french",
  "spanish",
  "hindi",
  "arabic",
  "italian",
  "german",
  "mandarin",
  "turkish",
  "russian",
  "portuguese",
  "greek",
  "urdu",
];

/** Default Multi-Language Mix includes all curated world languages */
export const DEFAULT_MIX_LANGUAGE_IDS: readonly string[] = ALL_LANGUAGE_IDS;

export const MAX_CUSTOM_TEXT_LENGTH = 80;

/**
 * Look up a curated language entry by id (falls back to English if omitted/invalid).
 */
export function getLanguageById(id?: string | null): LanguagePhrase {
  if (!id) return LANGUAGE_BY_ID.get(DEFAULT_LANGUAGE_ID)!;
  return (
    LANGUAGE_BY_ID.get(id.toLowerCase()) ??
    LANGUAGE_BY_ID.get(DEFAULT_LANGUAGE_ID)!
  );
}

/**
 * Normalizes and sanitizes user-provided Custom Text into clean uppercase
 * English/Latin ASCII characters (diacritics are folded, non-Latin scripts stripped).
 */
export function sanitizeLatinText(
  input: string,
  maxLength: number = MAX_CUSTOM_TEXT_LENGTH,
): string {
  const folded = input.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const asciiOnly = folded.replace(/[^A-Za-z0-9\s'.,!?&/-]/g, "");
  const collapsed = asciiOnly.replace(/\s+/g, " ").trim().toUpperCase();
  return collapsed.slice(0, maxLength).trim();
}

/**
 * Returns true if the input contains at least one valid English/Latin alphanumeric character.
 */
export function isValidLatinText(input: string): boolean {
  return /[A-Z0-9]/.test(sanitizeLatinText(input));
}

/**
 * Simple deterministic PRNG (Mulberry32) for reproducible Multi-Language Mix ordering.
 */
function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  let state = seed >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const j = Math.floor(rand * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Resolves the selected languages for Multi-Language Mix mode.
 */
export function getMixedLanguages(
  languageIds?: readonly string[],
  options?: { shuffle?: boolean; seed?: number },
): LanguagePhrase[] {
  const requestedIds =
    languageIds && languageIds.length > 0
      ? languageIds
      : DEFAULT_MIX_LANGUAGE_IDS;

  const seen = new Set<string>();
  const resolved: LanguagePhrase[] = [];

  for (const rawId of requestedIds) {
    const id = rawId.toLowerCase();
    if (seen.has(id)) continue;
    const lang = LANGUAGE_BY_ID.get(id);
    if (lang) {
      seen.add(id);
      resolved.push(lang);
    }
  }

  const baseList =
    resolved.length > 0
      ? resolved
      : DEFAULT_MIX_LANGUAGE_IDS.map((id) => getLanguageById(id));

  if (!options?.shuffle) {
    return baseList;
  }

  if (typeof options.seed === "number") {
    return seededShuffle(baseList, options.seed);
  }

  const copy = [...baseList];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Resolves any TextSourceConfig ("language", "custom", or "mix") into an ordered
 * non-empty array of uppercase Latin phrases ready for rendering or cycling.
 */
export function resolvePhrases(config: TextSourceConfig): string[] {
  if (config.mode === "custom") {
    const cleaned = sanitizeLatinText(config.customText ?? "");
    return [cleaned || getLanguageById(DEFAULT_LANGUAGE_ID).phrase];
  }

  if (config.mode === "mix") {
    return getMixedLanguages(config.mixLanguageIds, {
      shuffle: config.shuffleMix,
      seed: config.mixSeed,
    }).map((lang) => lang.phrase);
  }

  return [getLanguageById(config.languageId).phrase];
}

/**
 * Creates a stateless cycling stream of words or full phrases across one or more phrases.
 * Ideal for Multi-Language Mix mode where words/phrases cycle continuously across a canvas.
 */
export function buildCyclingStream(
  config: TextSourceConfig,
  options?: {
    /** "phrases" cycles full phrases; "words" interleaves/cycles individual words */
    granularity?: "phrases" | "words";
    /** Separator inserted between items when joining to a continuous string */
    separator?: string;
    /** Minimum character length to generate (defaults to one full cycle) */
    minLength?: number;
  },
): { items: string[]; text: string } {
  const phrases = resolvePhrases(config);
  const granularity = options?.granularity ?? "phrases";
  const separator = options?.separator ?? " • ";

  const items =
    granularity === "words"
      ? phrases.flatMap((phrase) => phrase.split(/\s+/).filter(Boolean))
      : phrases;

  const baseText = items.join(separator);
  const minLength = options?.minLength ?? 0;

  if (minLength <= 0 || baseText.length >= minLength) {
    return { items, text: baseText };
  }

  const repeats = Math.ceil((minLength + separator.length) / (baseText.length + separator.length));
  const repeated = Array.from({ length: repeats }, () => baseText).join(separator);
  return { items, text: repeated };
}

/**
 * Returns a character-at-index helper for continuous typography / ASCII pattern rendering.
 */
export function createTextCycler(
  config: TextSourceConfig,
  separator: string = "  ",
): {
  phrases: string[];
  pattern: string;
  charAt: (index: number) => string;
  phraseAt: (index: number) => string;
} {
  const phrases = resolvePhrases(config);
  const pattern = `${phrases.join(separator)}${separator}`;
  const patternLength = pattern.length;
  const phraseCount = phrases.length;

  return {
    phrases,
    pattern,
    charAt: (index: number) => {
      const normalized = ((index % patternLength) + patternLength) % patternLength;
      return pattern[normalized];
    },
    phraseAt: (index: number) => {
      const normalized = ((index % phraseCount) + phraseCount) % phraseCount;
      return phrases[normalized];
    },
  };
}
