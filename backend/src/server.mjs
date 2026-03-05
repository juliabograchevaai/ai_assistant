import http from "node:http";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { analyzeContent, refineCandidates, translateTexts } from "./openaiClient.mjs";
import { extractIncomingTextMessages, isWhatsAppConfigured, sendWhatsAppText } from "./whatsappClient.mjs";
import { listRecordsByPhone, saveAnalysisRecord } from "./recordStore.mjs";
import { normalizePhoneNumber } from "./phoneUtils.mjs";
import { getPhoneProfile, upsertPhoneProfile } from "./profileStore.mjs";
import { preparseText } from "./preparse.mjs";
import { scoreConfidence } from "./confidence.mjs";
import { mergeExtraction } from "./merge.mjs";
import { estimateTokenCount, getCachedExtraction, getExtractionCacheKey, setCachedExtraction } from "./cache.mjs";

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const DEBUG_MODE = /^(1|true|yes)$/i.test(String(process.env.DEBUG_MODE || "").trim());
const DEBUG_MAX_EVENTS = Number(process.env.DEBUG_MAX_EVENTS || 300);
const DEBUG_EVENTS = [];
const WHATSAPP_PROCESS_INLINE = !/^(0|false|no)$/i.test(String(process.env.WHATSAPP_PROCESS_INLINE || "true").trim());
const PARSER_PIPELINE_V2 = /^(1|true|yes)$/i.test(String(process.env.PARSER_PIPELINE_V2 || "true").trim());
const PARSER_PIPELINE_V2_SHADOW = /^(1|true|yes)$/i.test(String(process.env.PARSER_PIPELINE_V2_SHADOW || "").trim());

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

function safeError(error) {
  if (!error) return null;
  const isError = error instanceof Error;
  return {
    name: isError ? error.name : "Error",
    message: isError ? error.message : String(error),
    stack: isError ? error.stack : undefined
  };
}

function shortText(text, limit = 240) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit)}...`;
}

function maskPhone(phone) {
  const raw = String(phone || "").trim();
  if (raw.length <= 4) return raw;
  return `***${raw.slice(-4)}`;
}

function logDebug(event, details = {}) {
  if (!DEBUG_MODE) return;
  const entry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    event,
    ...details
  };
  DEBUG_EVENTS.push(entry);
  const max = Number.isFinite(DEBUG_MAX_EVENTS) ? Math.max(20, DEBUG_MAX_EVENTS) : 300;
  if (DEBUG_EVENTS.length > max) {
    DEBUG_EVENTS.splice(0, DEBUG_EVENTS.length - max);
  }
}

function getDebugEvents({ limit = 100, traceId = "" } = {}) {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(500, limit)) : 100;
  let events = DEBUG_EVENTS;
  if (traceId) {
    events = events.filter((e) => e.traceId === traceId);
  }
  return events.slice(-safeLimit).reverse();
}

function canAccessDebug(url) {
  if (!DEBUG_MODE) return false;
  const expected = String(process.env.DEBUG_ADMIN_TOKEN || "").trim();
  if (!expected) return false;
  const token = String(url.searchParams.get("token") || "").trim();
  return token === expected;
}

function collectWhatsAppStatusEvents(payload) {
  const events = [];
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value || {};
      const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
      for (const status of statuses) {
        const errors = Array.isArray(status?.errors)
          ? status.errors.map((e) => ({ code: e?.code || "", title: e?.title || "", message: e?.message || "" }))
          : [];
        events.push({
          status: String(status?.status || ""),
          recipient: maskPhone(status?.recipient_id || ""),
          messageId: String(status?.id || ""),
          timestamp: String(status?.timestamp || ""),
          errors
        });
      }
    }
  }
  return events;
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
  if (raw === "ru" || raw === "rus") return "Russian";
  if (raw === "en" || raw === "eng") return "English";
  if (raw === "he" || raw === "iw") return "Hebrew";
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

function fallbackAnalyzeContent(text) {
  const raw = String(text || "").trim();
  if (!raw) {
    return { summary: [], actionItems: [], deadlines: [], bringBuyItems: [], clarificationQuestions: [] };
  }

  const sentenceChunks = raw
    .split(/\n+|(?<=[.!?])\s+/u)
    .map((x) => x.trim())
    .filter(Boolean);
  const actionVerbPattern =
    /\b(bring|send|pay|confirm|submit|come|arrive|register|reply|fill|sign|prepare|принести|отправить|оплатить|подтвердить|прийти|заполнить|подписать|подготовить)\b|להביא|לשלוח|לשלם|לאשר|להגיע|להירשם/u;
  const timePattern = /\b(today|tomorrow|tonight|сегодня|завтра)\b|(?:\d{1,2}[:.]\d{2})/iu;

  const summary = [];
  const actionItems = [];
  const deadlines = [];

  for (const chunk of sentenceChunks) {
    const isAction = actionVerbPattern.test(chunk);
    const dueMatch = chunk.match(timePattern);
    const hasTiming = Boolean(dueMatch);
    if (isAction) {
      if (hasTiming) {
        deadlines.push({
          text: chunk.replace(/\s+/g, " ").trim(),
          dueDateText: dueMatch ? dueMatch[0] : "",
          child: null,
          source: ""
        });
      } else {
        actionItems.push({
          text: chunk.replace(/\s+/g, " ").trim(),
          dueDateText: "",
          child: null,
          source: ""
        });
      }
    } else if (hasTiming) {
      deadlines.push({
        text: chunk.replace(/\s+/g, " ").trim(),
        dueDateText: dueMatch ? dueMatch[0] : "",
        child: null,
        source: ""
      });
    } else {
      summary.push(chunk.replace(/\s+/g, " ").trim());
    }
  }

  return {
    summary,
    actionItems,
    deadlines,
    bringBuyItems: [],
    clarificationQuestions: []
  };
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
  const mergedDeadlines = dedupeByText(result?.deadlines).map((x) => ({
    text: x.text,
    dueDateText: x?.dueDateText || "",
    child: null,
    source: ""
  }));
  const summaryRaw = Array.isArray(result?.summary) ? result.summary.filter((x) => typeof x === "string" && x.trim()) : [];
  const filteredSummary = filterSummaryByActions(
    summaryRaw,
    mergedActions.concat(mergedDeadlines.map((x) => ({ text: x.text, dueDateText: x.dueDateText })))
  );

  return {
    summary: filteredSummary,
    actionItems: mergedActions.map((x) => ({ text: x.text, dueDateText: x.dueDateText || "", child: null, source: "" })),
    deadlines: mergedDeadlines,
    bringBuyItems: [],
    clarificationQuestions: Array.isArray(result?.clarificationQuestions) ? result.clarificationQuestions : [],
    meta: result?.meta && typeof result.meta === "object" ? result.meta : null
  };
}

function detectScriptHints(text) {
  const value = String(text || "");
  return {
    hasHebrew: /[\u0590-\u05FF]/.test(value),
    hasCyrillic: /[\u0400-\u04FF]/.test(value),
    hasLatin: /[A-Za-z]/.test(value)
  };
}

function needsTranslationForTarget(texts, targetLanguage) {
  const items = Array.isArray(texts) ? texts : [];
  if (items.length === 0) return false;
  const canonicalTarget = normalizePreferredLanguage(targetLanguage);
  const target = String(canonicalTarget || targetLanguage || "").trim().toLowerCase();
  if (!target) return false;

  let mismatch = 0;
  for (const text of items) {
    const hint = detectScriptHints(text);
    if ((target === "russian" || target === "русский") && !hint.hasCyrillic) mismatch += 1;
    else if ((target === "hebrew" || target === "עברית" || target === "иврит") && !hint.hasHebrew) mismatch += 1;
    else if ((target === "english" || target === "английский") && !hint.hasLatin) mismatch += 1;
  }
  return mismatch > 0;
}

async function localizeExtractionOutput(result, targetLanguage, traceId) {
  const canonicalTargetLanguage = normalizePreferredLanguage(targetLanguage) || targetLanguage;
  const summary = Array.isArray(result?.summary) ? result.summary : [];
  const actionItems = Array.isArray(result?.actionItems) ? result.actionItems : [];
  const deadlines = Array.isArray(result?.deadlines) ? result.deadlines : [];

  const textPool = [
    ...summary,
    ...actionItems.map((x) => String(x?.text || "").trim()),
    ...deadlines.map((x) => String(x?.text || "").trim())
  ].filter(Boolean);

  if (!needsTranslationForTarget(textPool, targetLanguage)) return result;

  try {
    const translated = await translateTexts({ texts: textPool, targetLanguage: canonicalTargetLanguage });
    let cursor = 0;
    const localizedSummary = summary.map(() => translated[cursor++] || "");
    const localizedActions = actionItems.map((item) => ({
      ...item,
      text: translated[cursor++] || item.text
    }));
    const localizedDeadlines = deadlines.map((item) => ({
      ...item,
      text: translated[cursor++] || item.text
    }));
    logDebug("output.localized", {
      traceId,
      targetLanguage: canonicalTargetLanguage,
      translatedCount: translated.length
    });
    return {
      ...result,
      summary: localizedSummary,
      actionItems: localizedActions,
      deadlines: localizedDeadlines
    };
  } catch (error) {
    logDebug("output.localized.failed", {
      traceId,
      error: safeError(error)
    });
    return result;
  }
}

async function runSmartAnalyzePipeline({
  prompt,
  text,
  targetLanguage,
  childNames = [],
  traceId = crypto.randomUUID()
}) {
  if (!PARSER_PIPELINE_V2) {
    let legacy = normalizeAnalysisResult(
      await analyzeContent({ prompt, text, targetLanguage, childNames })
    );
    legacy = await localizeExtractionOutput(legacy, targetLanguage, traceId);
    return {
      ...legacy,
      meta: {
        path: "legacy",
        confidenceAvg: 0,
        cacheUsed: false,
        candidateCount: 0,
        uncertainCount: 0
      }
    };
  }

  const cacheKey = getExtractionCacheKey({ text, targetLanguage, childNames });
  const cached = getCachedExtraction(cacheKey);
  if (cached) {
    logDebug("cache.hit", { traceId });
    return {
      ...cached,
      meta: {
        ...(cached.meta || {}),
        cacheUsed: true
      }
    };
  }
  logDebug("cache.miss", { traceId });

  const preparseResult = preparseText(text, { childNames });
  logDebug("preparse.done", {
    traceId,
    lineCount: preparseResult.stats.lineCount,
    uniqueCount: preparseResult.stats.uniqueCount,
    duplicateCount: preparseResult.stats.duplicateCount
  });

  const confidenceReport = scoreConfidence(preparseResult, { childNames });
  logDebug("gate.decision", {
    traceId,
    decision: confidenceReport.decision,
    confidenceAvg: confidenceReport.confidenceAvg,
    uncertainCount: confidenceReport.uncertainCandidates.length
  });

  let refined = null;
  if (confidenceReport.decision === "llm_refine" && confidenceReport.uncertainCandidates.length > 0) {
    const uncertainText = confidenceReport.uncertainCandidates.map((x) => x.text).join("\n");
    logDebug("llm.tokens.estimated", {
      traceId,
      estimated: estimateTokenCount(uncertainText),
      uncertainLineCount: confidenceReport.uncertainCandidates.length
    });
    try {
      refined = await refineCandidates({
        candidates: confidenceReport.uncertainCandidates,
        targetLanguage,
        childNames
      });
    } catch (error) {
      logDebug("analysis.refine.failed.rule_only", {
        traceId,
        error: safeError(error)
      });
      refined = null;
    }
  }

  const merged = mergeExtraction({
    preparseResult,
    confidenceReport,
    refinedResult: refined
  });
  logDebug("classification.final_counts", {
    traceId,
    summaryCount: merged.summary.length,
    taskCount: merged.actionItems.length,
    eventCount: merged.deadlines.length
  });

  const normalized = normalizeAnalysisResult(merged);
  let result = {
    ...normalized,
    deadlines: Array.isArray(merged.deadlines) ? merged.deadlines : [],
    meta: {
      ...(merged.meta || {}),
      path: confidenceReport.decision,
      confidenceAvg: confidenceReport.confidenceAvg,
      cacheUsed: false
    }
  };
  result = await localizeExtractionOutput(result, targetLanguage, traceId);

  if (PARSER_PIPELINE_V2_SHADOW) {
    try {
      const legacyRaw = await analyzeContent({ prompt, text, targetLanguage, childNames });
      const legacy = normalizeAnalysisResult(legacyRaw);
      logDebug("shadow.compare", {
        traceId,
        legacySummary: legacy.summary.length,
        legacyActions: legacy.actionItems.length,
        v2Summary: result.summary.length,
        v2Actions: result.actionItems.length,
        v2Events: result.deadlines.length
      });
    } catch (error) {
      logDebug("shadow.compare.failed", {
        traceId,
        error: safeError(error)
      });
    }
  }

  setCachedExtraction(cacheKey, result);
  return result;
}

function formatWhatsAppResult(result, targetLanguage) {
  const canonicalTargetLanguage = normalizePreferredLanguage(targetLanguage) || targetLanguage;
  const summary = Array.isArray(result?.summary) ? result.summary.filter(Boolean) : [];
  const actionItems = Array.isArray(result?.actionItems) ? result.actionItems.filter((x) => x?.text) : [];
  const events = Array.isArray(result?.deadlines) ? result.deadlines.filter((x) => x?.text) : [];

  const isRu = String(canonicalTargetLanguage || "").toLowerCase() === "russian";
  const labels = isRu
    ? {
        info: "Общая информация:",
        tasks: "Action points:",
        events: "События:",
        empty: "Действий не требуется."
      }
    : {
        info: "General info:",
        tasks: "Action points:",
        events: "Events:",
        empty: "No action items found."
      };

  const actionLines = actionItems
    .slice(0, 10)
    .map((item) => {
      const due = item?.dueDateText ? (isRu ? ` (срок: ${item.dueDateText})` : ` (due: ${item.dueDateText})`) : "";
      return `- ${item.text}${due}`;
    });
  const eventLines = events
    .slice(0, 8)
    .map((item) => (item?.dueDateText ? `- ${item.text} (${item.dueDateText})` : `- ${item.text}`));

  const summaryLines = summary.slice(0, 5).map((item) => `- ${item}`);

  if (summaryLines.length === 0 && actionLines.length > 0 && eventLines.length === 0) {
    return [labels.tasks, ...actionLines].join("\n").slice(0, 4096);
  }

  if (summaryLines.length > 0 && actionLines.length === 0 && eventLines.length === 0) {
    return [labels.info, ...summaryLines].join("\n").slice(0, 4096);
  }

  const blocks = [];
  if (summaryLines.length > 0) blocks.push(labels.info, ...summaryLines);
  if (eventLines.length > 0) {
    if (blocks.length > 0) blocks.push("");
    blocks.push(labels.events, ...eventLines);
  }
  if (actionLines.length > 0) {
    if (blocks.length > 0) blocks.push("");
    blocks.push(labels.tasks, ...actionLines);
  }

  if (blocks.length > 0) return blocks.join("\n").slice(0, 4096);

  return labels.empty;
}

async function processIncomingWhatsAppMessage(message, context = {}) {
  const traceId = context.traceId || crypto.randomUUID();
  const startedAt = Date.now();
  logDebug("message.received", {
    traceId,
    from: maskPhone(message.from),
    hasText: Boolean(message.text),
    textPreview: shortText(message.text),
    messageId: message.messageId || null
  });

  const profile = await getPhoneProfile(message.from);
  const languageFromCommand = detectLanguageFromCommand(message.text);
  const languageFromProfile = profile ? normalizePreferredLanguage(profile.preferredLanguage) : "";
  const languageFromDefault = normalizePreferredLanguage(process.env.WHATSAPP_DEFAULT_LANGUAGE?.trim());
  const targetLanguage =
    languageFromCommand ||
    languageFromProfile ||
    languageFromDefault ||
    "Russian";
  logDebug("message.language.selected", {
    traceId,
    targetLanguage,
    source:
      (languageFromCommand && "command") ||
      (languageFromProfile && "profile") ||
      (languageFromDefault && "default") ||
      "fallback"
  });

  const cleanedText = cleanMessageText(message.text);
  logDebug("message.cleaned", {
    traceId,
    textPreview: shortText(cleanedText),
    textLength: cleanedText.length
  });

  if (!cleanedText) {
    await sendWhatsAppText({
      to: message.from,
      text: "Send text (or forwarded messages), and I will summarize it. Use /lang en|ru|he to switch language."
    });
    logDebug("message.ignored.empty_text", { traceId });
    return;
  }

  const prompt =
    process.env.WHATSAPP_ANALYZE_PROMPT?.trim() ||
    "Create a concise parent-friendly digest and extract action items.";
  let result;
  try {
    logDebug("analysis.pipeline.start", { traceId, v2: PARSER_PIPELINE_V2 });
    result = await runSmartAnalyzePipeline({
      prompt,
      text: cleanedText,
      targetLanguage,
      childNames: [],
      traceId
    });
    logDebug("analysis.pipeline.success", {
      traceId,
      path: result?.meta?.path || "unknown",
      cacheUsed: Boolean(result?.meta?.cacheUsed)
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Smart pipeline failed, using fallback analyzer:", error);
    logDebug("analysis.pipeline.failed_fallback", {
      traceId,
      error: safeError(error)
    });
    result = await localizeExtractionOutput(
      normalizeAnalysisResult(fallbackAnalyzeContent(cleanedText)),
      targetLanguage,
      traceId
    );
  }
  const normalized = normalizeAnalysisResult(result);
  logDebug("analysis.normalized", {
    traceId,
    summaryCount: Array.isArray(normalized.summary) ? normalized.summary.length : 0,
    actionCount: Array.isArray(normalized.actionItems) ? normalized.actionItems.length : 0,
    eventCount: Array.isArray(normalized.deadlines) ? normalized.deadlines.length : 0
  });

  await sendWhatsAppText({
    to: message.from,
    text: formatWhatsAppResult(normalized, targetLanguage)
  });
  logDebug("message.reply.sent", {
    traceId,
    to: maskPhone(message.from)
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
    },
    analysisMeta: normalized.meta || null
  });
  logDebug("record.saved", {
    traceId,
    phone: maskPhone(message.from),
    elapsedMs: Date.now() - startedAt
  });
}

async function handleWhatsAppWebhook(rawBody, context = {}) {
  const traceId = context.traceId || crypto.randomUUID();
  logDebug("webhook.process.start", {
    traceId,
    bodyBytes: Buffer.byteLength(String(rawBody || ""), "utf-8")
  });
  const payload = parseJSONBody(rawBody);
  const statuses = collectWhatsAppStatusEvents(payload);
  for (const statusEvent of statuses) {
    logDebug("webhook.status", {
      traceId,
      status: statusEvent.status || "unknown",
      recipient: statusEvent.recipient || "",
      messageId: statusEvent.messageId || "",
      timestamp: statusEvent.timestamp || "",
      errors: statusEvent.errors || []
    });
  }
  const messages = extractIncomingTextMessages(payload);
  logDebug("webhook.process.parsed", {
    traceId,
    messageCount: messages.length
  });
  if (messages.length === 0) return;

  for (const message of messages) {
    try {
      await processIncomingWhatsAppMessage(message, { traceId });
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error("WhatsApp message handling failed:", error);
      logDebug("message.failed", {
        traceId,
        from: maskPhone(message.from),
        messageId: message.messageId || null,
        error: safeError(error)
      });
    }
  }
  logDebug("webhook.process.done", { traceId });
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
  const targetLanguage = normalizePreferredLanguage(String(body.targetLanguage || "Russian").trim()) || "Russian";
  const clientRecordID = String(body.clientRecordID || "").trim();
  const ownerPhone = normalizePhoneNumber(body.ownerPhone || "");
  const sourceChannel = String(body.sourceChannel || "app").trim() || "app";
  const childNames = Array.isArray(body.childNames)
    ? body.childNames.map((x) => String(x || "").trim()).filter(Boolean)
    : [];

  if (!text) return badRequest(res, "Field 'text' is required");

  const traceId = crypto.randomUUID();
  let ai;
  try {
    ai = await runSmartAnalyzePipeline({
      prompt,
      text,
      targetLanguage,
      childNames,
      traceId
    });
  } catch (error) {
    logDebug("analyze.endpoint.fallback", {
      traceId,
      error: safeError(error)
    });
    ai = await localizeExtractionOutput(
      normalizeAnalysisResult(fallbackAnalyzeContent(text)),
      targetLanguage,
      traceId
    );
  }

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
      },
      analysisMeta: ai.meta || null
    });
  }

  sendJSON(res, 200, {
    summary: Array.isArray(ai.summary) ? ai.summary : [],
    actionItems: normalizeItems(ai.actionItems),
    deadlines: normalizeItems(ai.deadlines),
    bringBuyItems: normalizeItems(ai.bringBuyItems),
    clarificationQuestions: Array.isArray(ai.clarificationQuestions) ? ai.clarificationQuestions : [],
    analysisMeta: ai.meta || null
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
  const targetLanguage = normalizePreferredLanguage(String(body.targetLanguage || "Russian").trim()) || "Russian";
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

async function handleDebugEvents(_req, res, url) {
  if (!canAccessDebug(url)) {
    return sendJSON(res, 403, { error: "Debug endpoint is disabled or unauthorized" });
  }
  const limit = Number(url.searchParams.get("limit") || 100);
  const traceId = String(url.searchParams.get("traceId") || "").trim();
  return sendJSON(res, 200, {
    debugMode: DEBUG_MODE,
    total: DEBUG_EVENTS.length,
    events: getDebugEvents({ limit, traceId })
  });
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
        debugMode: DEBUG_MODE,
        now: new Date().toISOString()
      });
    }

    if (req.method === "GET" && url.pathname === "/v1/debug/events") {
      return await handleDebugEvents(req, res, url);
    }

    if (req.method === "GET" && url.pathname === "/webhook") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
      const traceId = crypto.randomUUID();
      logDebug("webhook.verify.attempt", {
        traceId,
        mode: mode || null,
        hasToken: Boolean(token),
        hasChallenge: Boolean(challenge)
      });

      if (mode === "subscribe" && token && expectedToken && token === expectedToken && challenge) {
        logDebug("webhook.verify.success", { traceId });
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(challenge);
        return;
      }
      logDebug("webhook.verify.failed", { traceId });
      return sendJSON(res, 403, { error: "Webhook verification failed" });
    }

    if (req.method === "POST" && url.pathname === "/webhook") {
      const traceId = crypto.randomUUID();
      const rawBody = await readRawBody(req);
      logDebug("webhook.receive", {
        traceId,
        bodyBytes: Buffer.byteLength(rawBody, "utf-8")
      });
      if (!verifyWhatsAppSignature(rawBody, req)) {
        logDebug("webhook.signature.invalid", { traceId });
        return sendJSON(res, 401, { error: "Invalid webhook signature" });
      }
      logDebug("webhook.signature.ok", { traceId });

      const configured = isWhatsAppConfigured();
      logDebug("webhook.ack.prepare", {
        traceId,
        configured,
        processInline: WHATSAPP_PROCESS_INLINE
      });

      if (!configured) {
        // eslint-disable-next-line no-console
        console.error("WhatsApp webhook received but credentials are not configured.");
        logDebug("webhook.not_configured", { traceId });
        sendJSON(res, 200, { received: true, configured: false, processed: false });
        return;
      }

      if (WHATSAPP_PROCESS_INLINE) {
        await handleWhatsAppWebhook(rawBody, { traceId });
        sendJSON(res, 200, { received: true, configured: true, processed: true, mode: "inline" });
        logDebug("webhook.ack.sent", { traceId, configured: true, processed: true, mode: "inline" });
        return;
      }

      sendJSON(res, 200, { received: true, configured: true, processed: false, mode: "background" });
      logDebug("webhook.ack.sent", { traceId, configured: true, processed: false, mode: "background" });
      void handleWhatsAppWebhook(rawBody, { traceId });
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
    logDebug("request.failed", { error: safeError(error) });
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
