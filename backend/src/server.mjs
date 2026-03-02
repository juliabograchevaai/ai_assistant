import http from "node:http";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { analyzeContent, translateTexts } from "./openaiClient.mjs";
import { extractIncomingTextMessages, isWhatsAppConfigured, sendWhatsAppText } from "./whatsappClient.mjs";
import { listRecordsByPhone, saveAnalysisRecord } from "./recordStore.mjs";
import { normalizePhoneNumber } from "./phoneUtils.mjs";
import { getPhoneProfile, upsertPhoneProfile } from "./profileStore.mjs";

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";

function sendJSON(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  res.end(JSON.stringify(payload));
}

function badRequest(res, message) {
  sendJSON(res, 400, { error: message });
}

async function readJSONBody(req) {
  const raw = await readRawBody(req);
  return parseJSONBody(raw);
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf-8");
}

function parseJSONBody(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("Invalid JSON body");
  }
}

function routeURL(req) {
  return new URL(req.url || "/", "http://localhost");
}

function verifyWhatsAppSignature(rawBody, req) {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) return true;
  const signature = req.headers["x-hub-signature-256"];
  if (!signature || typeof signature !== "string") return false;
  if (!signature.startsWith("sha256=")) return false;

  const digest = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const expected = `sha256=${digest}`;
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function detectLanguageFromCommand(text) {
  const normalized = String(text || "").toLowerCase();
  if (normalized.startsWith("/lang en")) return "English";
  if (normalized.startsWith("/lang ru")) return "Russian";
  if (normalized.startsWith("/lang he")) return "Hebrew";
  return null;
}

function normalizePreferredLanguage(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (raw === "russian" || raw === "русский") return "Russian";
  if (raw === "english" || raw === "английский") return "English";
  if (raw === "hebrew" || raw === "עברית" || raw === "иврит") return "Hebrew";
  return String(value || "").trim();
}

function cleanMessageText(text) {
  return String(text || "")
    .replace(/^\/lang\s+(en|ru|he)\s*$/i, "")
    .trim();
}

function normalizeTextKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeByText(items) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item.text !== "string") continue;
    const key = normalizeTextKey(item.text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function findOverlappingKey(map, key) {
  for (const existingKey of map.keys()) {
    if (existingKey === key) return existingKey;
    if (existingKey.includes(key) || key.includes(existingKey)) return existingKey;
  }
  return null;
}

function mergeActionLikeItems(result) {
  const actionItems = dedupeByText(result?.actionItems);
  const deadlines = dedupeByText(result?.deadlines);
  const bringBuyItems = dedupeByText(result?.bringBuyItems);

  const byKey = new Map();
  for (const item of actionItems) {
    const key = normalizeTextKey(item.text);
    if (!key) continue;
    byKey.set(key, {
      text: item.text,
      dueDateText: ""
    });
  }

  for (const item of deadlines) {
    const key = normalizeTextKey(item.text);
    if (!key) continue;
    const matchKey = findOverlappingKey(byKey, key);
    const existing = matchKey ? byKey.get(matchKey) : null;
    if (existing) {
      if (item.text.length > existing.text.length) existing.text = item.text;
      if (!existing.dueDateText && item.dueDateText) existing.dueDateText = item.dueDateText;
    } else {
      byKey.set(key, { text: item.text, dueDateText: item.dueDateText || "" });
    }
  }

  for (const item of bringBuyItems) {
    const key = normalizeTextKey(item.text);
    if (!key) continue;
    const matchKey = findOverlappingKey(byKey, key);
    if (matchKey || byKey.has(key)) continue;
    byKey.set(key, { text: item.text, dueDateText: item.dueDateText || "" });
  }

  return Array.from(byKey.values());
}

function filterSummaryByActions(summary, mergedActions) {
  const actionKeys = new Set(mergedActions.map((x) => normalizeTextKey(x.text)).filter(Boolean));
  if (actionKeys.size === 0) return summary;
  return summary.filter((line) => {
    const key = normalizeTextKey(line);
    if (!key) return false;
    for (const actionKey of actionKeys) {
      if (!actionKey) continue;
      if (key === actionKey) return false;
      if (key.includes(actionKey) || actionKey.includes(key)) return false;
    }
    return true;
  });
}

function normalizeAnalysisResult(result) {
  const mergedActions = mergeActionLikeItems(result);
  const summaryRaw = Array.isArray(result?.summary) ? result.summary.filter((x) => typeof x === "string" && x.trim()) : [];
  const filteredSummary = filterSummaryByActions(summaryRaw, mergedActions);

  return {
    summary: filteredSummary,
    actionItems: mergedActions.map((x) => ({ text: x.text, dueDateText: x.dueDateText || "", child: null, source: "" })),
    deadlines: [],
    bringBuyItems: [],
    clarificationQuestions: Array.isArray(result?.clarificationQuestions) ? result.clarificationQuestions : []
  };
}

function formatWhatsAppResult(result, targetLanguage) {
  const summary = Array.isArray(result?.summary) ? result.summary.filter(Boolean) : [];
  const actionItems = Array.isArray(result?.actionItems) ? result.actionItems.filter((x) => x?.text) : [];

  const actionLines = actionItems
    .slice(0, 10)
    .map((item) => {
      const due = item?.dueDateText ? ` (срок: ${item.dueDateText})` : "";
      return `- ${item.text}${due}`;
    });

  const summaryLines = summary.slice(0, 5).map((item) => `- ${item}`);

  if (actionLines.length > 0 && summaryLines.length === 0) {
    return ["Action points:", ...actionLines].join("\n").slice(0, 4096);
  }

  if (summaryLines.length > 0 && actionLines.length === 0) {
    return ["Общая информация:", ...summaryLines].join("\n").slice(0, 4096);
  }

  if (actionItems.length > 0) {
    return ["Общая информация:", ...summaryLines, "", "Action points:", ...actionLines]
      .join("\n")
      .slice(0, 4096);
  }

  return targetLanguage === "Russian" ? "Действий не требуется." : "No action items found.";
}

async function processIncomingWhatsAppMessage(message) {
  const profile = await getPhoneProfile(message.from);
  const targetLanguage =
    detectLanguageFromCommand(message.text) ||
    (profile ? normalizePreferredLanguage(profile.preferredLanguage) : "") ||
    normalizePreferredLanguage(process.env.WHATSAPP_DEFAULT_LANGUAGE?.trim()) ||
    "Russian";
  const cleanedText = cleanMessageText(message.text);

  if (!cleanedText) {
    await sendWhatsAppText({
      to: message.from,
      text: "Send text (or forwarded messages), and I will summarize it. Use /lang en|ru|he to switch language."
    });
    return;
  }

  const prompt =
    process.env.WHATSAPP_ANALYZE_PROMPT?.trim() ||
    "Create a concise parent-friendly digest and extract action items.";
  const result = await analyzeContent({
    prompt,
    text: cleanedText,
    targetLanguage,
    childNames: []
  });
  const normalized = normalizeAnalysisResult(result);

  await sendWhatsAppText({
    to: message.from,
    text: formatWhatsAppResult(normalized, targetLanguage)
  });

  await saveAnalysisRecord({
    phone: message.from,
    sourceChannel: "whatsapp",
    providerMessageID: message.messageId,
    input: {
      prompt,
      text: cleanedText,
      childNames: []
    },
    analysis: {
      targetLanguage,
      summary: Array.isArray(normalized.summary) ? normalized.summary : [],
      actionItems: normalizeItems(normalized.actionItems),
      deadlines: normalizeItems(normalized.deadlines),
      bringBuyItems: normalizeItems(normalized.bringBuyItems),
      clarificationQuestions: Array.isArray(normalized.clarificationQuestions) ? normalized.clarificationQuestions : []
    }
  });
}

async function handleWhatsAppWebhook(rawBody) {
  const payload = parseJSONBody(rawBody);
  const messages = extractIncomingTextMessages(payload);
  if (messages.length === 0) return;

  for (const message of messages) {
    try {
      await processIncomingWhatsAppMessage(message);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error("WhatsApp message handling failed:", error);
    }
  }
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => ({
    ...item,
    child: typeof item?.child === "string" ? item.child : null,
    source: typeof item?.source === "string" ? item.source : ""
  }));
}

async function handleAnalyze(req, res) {
  const body = await readJSONBody(req);
  const prompt = String(body.prompt || "").trim();
  const text = String(body.text || "").trim();
  const targetLanguage = String(body.targetLanguage || "Russian").trim();
  const clientRecordID = String(body.clientRecordID || "").trim();
  const ownerPhone = normalizePhoneNumber(body.ownerPhone || "");
  const sourceChannel = String(body.sourceChannel || "app").trim() || "app";
  const childNames = Array.isArray(body.childNames)
    ? body.childNames.map((x) => String(x || "").trim()).filter(Boolean)
    : [];

  if (!text) return badRequest(res, "Field 'text' is required");

  const aiRaw = await analyzeContent({ prompt, text, targetLanguage, childNames });
  const ai = normalizeAnalysisResult(aiRaw);
  if (ownerPhone) {
    await saveAnalysisRecord({
      phone: ownerPhone,
      sourceChannel,
      clientRecordID,
      input: { prompt, text, childNames },
      analysis: {
        targetLanguage,
        summary: Array.isArray(ai.summary) ? ai.summary : [],
        actionItems: normalizeItems(ai.actionItems),
        deadlines: normalizeItems(ai.deadlines),
        bringBuyItems: normalizeItems(ai.bringBuyItems),
        clarificationQuestions: Array.isArray(ai.clarificationQuestions) ? ai.clarificationQuestions : []
      }
    });
  }

  sendJSON(res, 200, {
    summary: Array.isArray(ai.summary) ? ai.summary : [],
    actionItems: normalizeItems(ai.actionItems),
    deadlines: normalizeItems(ai.deadlines),
    bringBuyItems: normalizeItems(ai.bringBuyItems),
    clarificationQuestions: Array.isArray(ai.clarificationQuestions) ? ai.clarificationQuestions : []
  });
}

async function handleRecordsList(_req, res, url) {
  const phone = normalizePhoneNumber(url.searchParams.get("phone") || "");
  if (!phone) return badRequest(res, "Query parameter 'phone' is required");

  const limitRaw = Number(url.searchParams.get("limit") || 200);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(1000, limitRaw)) : 200;
  const records = await listRecordsByPhone(phone, { limit });
  sendJSON(res, 200, { records });
}

async function handleTranslate(req, res) {
  const body = await readJSONBody(req);
  const targetLanguage = String(body.targetLanguage || "Russian").trim();
  const texts = Array.isArray(body.texts) ? body.texts : [];
  if (texts.length === 0) return badRequest(res, "Field 'texts' must be a non-empty array");

  const translations = await translateTexts({ texts, targetLanguage });
  sendJSON(res, 200, { translations });
}

async function handleProfileUpsert(req, res) {
  const body = await readJSONBody(req);
  const phone = normalizePhoneNumber(body.phone || "");
  const preferredLanguage = normalizePreferredLanguage(body.preferredLanguage) || "Russian";
  if (!phone) return badRequest(res, "Field 'phone' is required");

  const profile = await upsertPhoneProfile({ phone, preferredLanguage });
  return sendJSON(res, 200, { profile });
}

export async function handleRequest(req, res) {
  try {
    const url = routeURL(req);

    if (req.method === "OPTIONS") {
      return sendJSON(res, 204, {});
    }

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJSON(res, 200, {
        ok: true,
        service: "family-assistant-backend",
        now: new Date().toISOString()
      });
    }

    if (req.method === "GET" && url.pathname === "/webhook") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();

      if (mode === "subscribe" && token && expectedToken && token === expectedToken && challenge) {
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(challenge);
        return;
      }
      return sendJSON(res, 403, { error: "Webhook verification failed" });
    }

    if (req.method === "POST" && url.pathname === "/webhook") {
      const rawBody = await readRawBody(req);
      if (!verifyWhatsAppSignature(rawBody, req)) {
        return sendJSON(res, 401, { error: "Invalid webhook signature" });
      }

      sendJSON(res, 200, { received: true, configured: isWhatsAppConfigured() });

      if (!isWhatsAppConfigured()) {
        // eslint-disable-next-line no-console
        console.error("WhatsApp webhook received but credentials are not configured.");
        return;
      }

      void handleWhatsAppWebhook(rawBody);
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/translate") {
      return await handleTranslate(req, res);
    }

    if (req.method === "POST" && url.pathname === "/v1/analyze") {
      return await handleAnalyze(req, res);
    }

    if (req.method === "GET" && url.pathname === "/v1/records") {
      return await handleRecordsList(req, res, url);
    }

    if (req.method === "POST" && url.pathname === "/v1/profile/upsert") {
      return await handleProfileUpsert(req, res);
    }

    return sendJSON(res, 404, { error: "Not found" });
  } catch (error) {
    return sendJSON(res, 500, {
      error: error instanceof Error ? error.message : "Internal server error"
    });
  }
}

function runAsStandaloneServer() {
  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  server.listen(PORT, HOST, () => {
    // eslint-disable-next-line no-console
    console.log(`Family Assistant backend listening on http://${HOST}:${PORT}`);
  });
}

const executedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (executedDirectly) {
  runAsStandaloneServer();
}
