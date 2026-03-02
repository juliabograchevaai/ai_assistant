import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizePhoneNumber } from "./phoneUtils.mjs";

const DATA_DIR =
  process.env.DATA_DIR?.trim() ||
  (process.env.VERCEL ? "/tmp/family-assistant-data" : path.resolve(process.cwd(), "data"));
const PROFILES_FILE = path.join(DATA_DIR, "profiles.json");

async function loadAll() {
  try {
    const raw = await readFile(PROFILES_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveAll(profiles) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(PROFILES_FILE, JSON.stringify(profiles, null, 2), "utf-8");
}

function normalizeLanguage(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "Russian";
  if (raw === "russian" || raw === "русский") return "Russian";
  if (raw === "english" || raw === "английский") return "English";
  if (raw === "hebrew" || raw === "עברית" || raw === "иврит") return "Hebrew";
  return String(value || "").trim() || "Russian";
}

export async function upsertPhoneProfile({ phone, preferredLanguage }) {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) return null;

  const all = await loadAll();
  const language = normalizeLanguage(preferredLanguage);
  const existingIndex = all.findIndex((x) => x.phone === normalizedPhone);
  const next = {
    phone: normalizedPhone,
    preferredLanguage: language,
    updatedAt: new Date().toISOString()
  };

  if (existingIndex >= 0) {
    all[existingIndex] = next;
  } else {
    all.push(next);
  }
  await saveAll(all);
  return next;
}

export async function getPhoneProfile(phone) {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) return null;
  const all = await loadAll();
  return all.find((x) => x.phone === normalizedPhone) || null;
}
