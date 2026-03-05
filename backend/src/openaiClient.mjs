const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const ANALYZE_OUTPUT_SHAPE = {
  summary: ["string"],
  actionItems: [{ text: "string", child: "string or null", source: "string" }],
  deadlines: [{ text: "string", dueDateText: "string", child: "string or null", source: "string" }],
  bringBuyItems: [{ text: "string", dueDateText: "string", child: "string or null", source: "string" }],
  clarificationQuestions: ["string"]
};
const REFINE_OUTPUT_SHAPE = {
  summary: ["string"],
  actionItems: [{ text: "string", dueDateText: "string", source: "string" }],
  deadlines: [{ text: "string", dueDateText: "string", source: "string" }]
};

function assertAPIKey() {
  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_API_KEY.trim()) {
    throw new Error("OPENAI_API_KEY is not set");
  }
  return process.env.OPENAI_API_KEY.trim();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postChatCompletion(messages, { model = "gpt-4.1-mini", temperature = 0.2 } = {}) {
  const apiKey = assertAPIKey();
  let lastError = null;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const response = await fetch(OPENAI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature,
          messages
        }),
        signal: controller.signal
      });
      clearTimeout(timer);

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const reason = payload?.error?.message || `OpenAI request failed with ${response.status}`;
        throw new Error(reason);
      }

      const text = payload?.choices?.[0]?.message?.content;
      if (!text || typeof text !== "string") {
        throw new Error("OpenAI returned empty response");
      }
      return text;
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await delay(350 * attempt);
      }
    }
  }
  throw lastError || new Error("OpenAI request failed");
}

function safeParseJSON(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export async function translateTexts({ texts, targetLanguage }) {
  const cleaned = Array.isArray(texts)
    ? texts.map((t) => String(t ?? "").trim()).filter(Boolean)
    : [];
  if (cleaned.length === 0) return [];

  const messages = [
    {
      role: "system",
      content: "You are a strict translation engine. Return only JSON."
    },
    {
      role: "user",
      content:
        `Translate every item to ${targetLanguage}. Preserve dates, names and intent.\n` +
        `Return JSON with shape {"translations":["..."]} and same array length.\n` +
        `Input: ${JSON.stringify({ texts: cleaned })}`
    }
  ];

  const raw = await postChatCompletion(messages, { temperature: 0 });
  const parsed = safeParseJSON(raw, {});
  const translated = Array.isArray(parsed.translations) ? parsed.translations : [];
  if (translated.length !== cleaned.length) {
    throw new Error("Translation output shape mismatch");
  }
  return translated;
}

export async function analyzeContent({ prompt, text, targetLanguage, childNames }) {
  const messages = [
    {
      role: "system",
      content:
        "You extract actionable family school updates. Return only JSON." +
        " Never invent facts. If unknown, leave empty or add to clarifications." +
        " Separate content into two non-overlapping groups: summary (context/facts) and actionItems (things to do)." +
        " The same idea must not appear in both summary and actionItems."
    },
    {
      role: "user",
      content:
        "Language for output: Russian\n" +
        "Children: []\n" +
        "User prompt: Summarize and extract actions\n" +
        "Return strict JSON:\n" +
        JSON.stringify(ANALYZE_OUTPUT_SHAPE, null, 2) +
        "\nInput text:\nЗавтра идем в библиотеку, всем принести ножницы."
    },
    {
      role: "assistant",
      content: JSON.stringify(
        {
          summary: ["Завтра идем в библиотеку."],
          actionItems: [{ text: "Принести ножницы (завтра).", child: null, source: "Завтра идем в библиотеку, всем принести ножницы." }],
          deadlines: [],
          bringBuyItems: [],
          clarificationQuestions: []
        },
        null,
        2
      )
    },
    {
      role: "user",
      content:
        "Language for output: Russian\n" +
        "Children: []\n" +
        "User prompt: Summarize and extract actions\n" +
        "Return strict JSON:\n" +
        JSON.stringify(ANALYZE_OUTPUT_SHAPE, null, 2) +
        "\nInput text:\nהשבת פרשת תרומה💘\nמפקד בסניף בשעה 16:00‼️🎉\nממליצים להביא תיק עם בקבוק מים וחטיף!!!\nמחכים לראות את כולם!!💗\nשבת שלום"
    },
    {
      role: "assistant",
      content: JSON.stringify(
        {
          summary: ["Завтра встреча в снифе в 16:00."],
          actionItems: [{ text: "Принести рюкзак с бутылкой воды и хатифом.", child: null, source: "ממליצים להביא תיק עם בקבוק מים וחטיף!!!" }],
          deadlines: [],
          bringBuyItems: [],
          clarificationQuestions: []
        },
        null,
        2
      )
    },
    {
      role: "user",
      content:
        `Language for output: ${targetLanguage}\n` +
        `Children: ${JSON.stringify(childNames || [])}\n` +
        `User prompt: ${prompt || "Summarize and extract actions"}\n` +
        "Rules:\n" +
        "- summary must contain only context/facts and no actionable obligations.\n" +
        "- actionItems must contain only concrete actions.\n" +
        "- no semantic duplicates between summary and actionItems.\n" +
        "- keep time expressions as in source text when possible.\n" +
        "Return strict JSON:\n" +
        JSON.stringify(ANALYZE_OUTPUT_SHAPE, null, 2) +
        `\nInput text:\n${text}`
    }
  ];

  const raw = await postChatCompletion(messages, { temperature: 0.1 });
  const parsed = safeParseJSON(raw, null);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Analyze output is not valid JSON");
  }
  return parsed;
}

export async function refineCandidates({ candidates, targetLanguage, childNames }) {
  const lines = Array.isArray(candidates)
    ? candidates
        .map((x) => String(x?.text || "").trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];
  if (lines.length === 0) {
    return { summary: [], actionItems: [], deadlines: [] };
  }

  const messages = [
    {
      role: "system",
      content:
        "You refine uncertain school chat lines into structured output. Return only strict JSON." +
        " Keep outputs short and factual. Do not duplicate same idea across blocks." +
        " If line has explicit day/time, classify as deadlines (events)."
    },
    {
      role: "user",
      content:
        `Output language: ${targetLanguage}\n` +
        `Children context: ${JSON.stringify(childNames || [])}\n` +
        "Classify each line into one of: summary (info only), actionItems (tasks), deadlines (events with day/time).\n" +
        "Rules:\n" +
        "- No overlap/duplicates between arrays.\n" +
        "- Keep time words from source (e.g. tomorrow, 16:00).\n" +
        "- If uncertain, put into summary.\n" +
        "Return JSON shape:\n" +
        JSON.stringify(REFINE_OUTPUT_SHAPE, null, 2) +
        `\nInput lines:\n${JSON.stringify(lines)}`
    }
  ];

  const raw = await postChatCompletion(messages, { temperature: 0 });
  const parsed = safeParseJSON(raw, null);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Refine output is not valid JSON");
  }

  return {
    summary: Array.isArray(parsed.summary) ? parsed.summary : [],
    actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
    deadlines: Array.isArray(parsed.deadlines) ? parsed.deadlines : []
  };
}
