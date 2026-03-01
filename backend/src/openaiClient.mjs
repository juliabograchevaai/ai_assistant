const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const ANALYZE_OUTPUT_SHAPE = {
  summary: ["string"],
  actionItems: [{ text: "string", child: "string or null", source: "string" }],
  deadlines: [{ text: "string", dueDateText: "string", child: "string or null", source: "string" }],
  bringBuyItems: [{ text: "string", dueDateText: "string", child: "string or null", source: "string" }],
  clarificationQuestions: ["string"]
};

function assertAPIKey() {
  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_API_KEY.trim()) {
    throw new Error("OPENAI_API_KEY is not set");
  }
  return process.env.OPENAI_API_KEY.trim();
}

async function postChatCompletion(messages, { model = "gpt-4.1-mini", temperature = 0.2 } = {}) {
  const apiKey = assertAPIKey();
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
    })
  });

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
