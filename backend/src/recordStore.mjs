import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { normalizePhoneNumber } from "./phoneUtils.mjs";

const DATA_DIR =
  process.env.DATA_DIR?.trim() ||
  (process.env.VERCEL ? "/tmp/family-assistant-data" : path.resolve(process.cwd(), "data"));
const RECORDS_FILE = path.join(DATA_DIR, "records.json");

async function loadAll() {
  try {
    const raw = await readFile(RECORDS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveAll(records) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(RECORDS_FILE, JSON.stringify(records, null, 2), "utf-8");
}

function nowISO() {
  return new Date().toISOString();
}

function createRecordID(preferredID) {
  const value = normalizeText(preferredID);
  if (value && crypto.randomUUID && /^[0-9a-fA-F-]{36}$/.test(value)) {
    return value;
  }
  return crypto.randomUUID();
}

function normalizeText(value) {
  return String(value || "").trim();
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => ({
      text: normalizeText(item?.text),
      dueDateText: normalizeText(item?.dueDateText),
      child: normalizeText(item?.child) || null,
      source: normalizeText(item?.source)
    }))
    .filter((item) => item.text.length > 0);
}

export async function saveAnalysisRecord({
  phone,
  sourceChannel,
  clientRecordID = null,
  providerMessageID = null,
  input,
  analysis,
  analysisMeta = null
}) {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) return null;

  const all = await loadAll();
  if (providerMessageID) {
    const existing = all.find((x) => x.providerMessageID && x.providerMessageID === providerMessageID);
    if (existing) return existing;
  }

  const record = {
    id: createRecordID(clientRecordID),
    phone: normalizedPhone,
    sourceChannel: normalizeText(sourceChannel) || "app",
    providerMessageID: providerMessageID || null,
    createdAt: nowISO(),
    input: {
      prompt: normalizeText(input?.prompt),
      text: normalizeText(input?.text),
      childNames: Array.isArray(input?.childNames)
        ? input.childNames.map((x) => normalizeText(x)).filter(Boolean)
        : []
    },
    analysis: {
      targetLanguage: normalizeText(analysis?.targetLanguage) || "Russian",
      summary: Array.isArray(analysis?.summary) ? analysis.summary.map((x) => normalizeText(x)).filter(Boolean) : [],
      actionItems: normalizeItems(analysis?.actionItems),
      deadlines: normalizeItems(analysis?.deadlines),
      bringBuyItems: normalizeItems(analysis?.bringBuyItems),
      clarificationQuestions: Array.isArray(analysis?.clarificationQuestions)
        ? analysis.clarificationQuestions.map((x) => normalizeText(x)).filter(Boolean)
        : []
    },
    analysisMeta:
      analysisMeta && typeof analysisMeta === "object"
        ? {
            path: normalizeText(analysisMeta.path),
            confidenceAvg: Number(analysisMeta.confidenceAvg || 0),
            cacheUsed: Boolean(analysisMeta.cacheUsed),
            candidateCount: Number(analysisMeta.candidateCount || 0),
            uncertainCount: Number(analysisMeta.uncertainCount || 0)
          }
        : null
  };

  all.push(record);
  all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  await saveAll(all);
  return record;
}

export async function listRecordsByPhone(phone, { limit = 200 } = {}) {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) return [];

  const all = await loadAll();
  return all.filter((x) => x.phone === normalizedPhone).slice(0, limit);
}
