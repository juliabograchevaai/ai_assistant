function normalizeLine(line) {
  return String(line || "")
    .replace(/\u200e|\u200f|\u202a|\u202c/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/[!！]{2,}/g, "!")
    .replace(/[?？]{2,}/g, "?")
    .trim();
}

function normalizeKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWord(text, word) {
  const source = String(text || "");
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(word)}(?=$|[^\\p{L}\\p{N}])`, "iu");
  return pattern.test(source);
}

function containsAnyWord(text, words) {
  return words.some((word) => containsWord(text, word));
}

function splitIntoAtomicLines(text) {
  const byNewline = String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean);

  const out = [];
  for (const line of byNewline) {
    const parts = line.split(/[;•]+/).map((x) => x.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    out.push(...parts);
  }
  return out;
}

function detectLanguageHints(text) {
  const raw = String(text || "");
  return {
    hasHebrew: /[\u0590-\u05FF]/.test(raw),
    hasCyrillic: /[\u0400-\u04FF]/.test(raw),
    hasLatin: /[A-Za-z]/.test(raw)
  };
}

function detectSignals(line) {
  const value = String(line || "");
  const lc = value.toLowerCase();

  const hasTime = /\b\d{1,2}[:.]\d{2}\b/.test(lc);
  const hasDate = /\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/.test(lc);
  const hasDayWord = containsAnyWord(value, [
    "today", "tomorrow", "tonight",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "сегодня", "завтра", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье",
    "היום", "מחר"
  ]);
  const hasActionVerb = containsAnyWord(value, [
    "bring", "send", "pay", "confirm", "submit", "come", "arrive", "register", "reply", "fill", "sign", "prepare", "upload", "pack",
    "принести", "отправить", "оплатить", "подтвердить", "прийти", "заполнить", "подписать", "подготовить", "взять", "сдать", "купить",
    "надо", "нужно", "должны", "должен", "должна",
    "להביא", "לשלוח", "לשלם", "לאשר", "להגיע", "להירשם", "לקחת", "להכין"
  ]);
  const hasEventVerb = containsAnyWord(value, [
    "meeting", "event", "trip", "lesson", "class", "assembly", "rehearsal", "library",
    "встреча", "собрание", "поездка", "урок", "мероприятие", "линейка", "библиотека",
    "מפקד", "מפגש", "טיול", "אירוע", "ספרייה", "בסניף"
  ]);
  const hasQuestion = /[?？]|\b(кто|куда|когда|what|when|where|איך|מתי|איפה)\b/i.test(value);

  return {
    hasTime,
    hasDate,
    hasDayWord,
    hasActionVerb,
    hasEventVerb,
    hasQuestion
  };
}

function classifyType(signals) {
  if (signals.hasActionVerb && !(signals.hasTime || signals.hasDate || signals.hasDayWord)) {
    return "task";
  }
  if (signals.hasTime || signals.hasDate || signals.hasDayWord || signals.hasEventVerb) {
    return signals.hasActionVerb ? "task" : "event";
  }
  if (signals.hasActionVerb) return "task";
  return "info";
}

export function preparseText(text, opts = {}) {
  const normalizedText = String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  const languageHints = detectLanguageHints(normalizedText);
  const rawLines = splitIntoAtomicLines(normalizedText);
  const seen = new Map();

  const candidates = [];
  for (const rawLine of rawLines) {
    const line = normalizeLine(rawLine);
    if (!line) continue;
    const key = normalizeKey(line);
    if (!key) continue;

    const previous = seen.get(key);
    if (previous) {
      previous.repeatCount += 1;
      continue;
    }

    const signals = detectSignals(line);
    const candidate = {
      id: `c_${candidates.length + 1}`,
      text: line,
      sourceLine: rawLine,
      normalizedKey: key,
      repeatCount: 1,
      candidateType: classifyType(signals),
      signals
    };
    seen.set(key, candidate);
    candidates.push(candidate);
  }

  return {
    normalizedText,
    languageHints,
    childNames: Array.isArray(opts.childNames) ? opts.childNames : [],
    candidates,
    stats: {
      lineCount: rawLines.length,
      uniqueCount: candidates.length,
      duplicateCount: Math.max(0, rawLines.length - candidates.length)
    }
  };
}
