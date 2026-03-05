import crypto from "node:crypto";

const CACHE = new Map();
const TTL_MS = Math.max(60_000, Number(process.env.PARSER_CACHE_TTL_SEC || 3600) * 1000);

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getExtractionCacheKey({ text, targetLanguage, childNames }) {
  const payload = JSON.stringify({
    text: normalizeText(text),
    targetLanguage: String(targetLanguage || "Russian"),
    childNames: Array.isArray(childNames) ? childNames.map((x) => String(x || "").trim().toLowerCase()).sort() : []
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export function getCachedExtraction(key) {
  const entry = CACHE.get(String(key || ""));
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    CACHE.delete(String(key || ""));
    return null;
  }
  return entry.value;
}

export function setCachedExtraction(key, value) {
  if (!key) return;
  CACHE.set(String(key), {
    at: Date.now(),
    value
  });
  if (CACHE.size > 500) {
    const firstKey = CACHE.keys().next().value;
    if (firstKey) CACHE.delete(firstKey);
  }
}

export function estimateTokenCount(text) {
  const chars = String(text || "").length;
  return Math.ceil(chars / 4);
}
