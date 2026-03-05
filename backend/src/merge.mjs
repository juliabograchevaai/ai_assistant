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

function pickDueDateText(text) {
  const value = String(text || "");
  const dueMatch = value.match(/\d{1,2}[:.]\d{2}|\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?/i);
  if (dueMatch) return dueMatch[0];
  const dayWord = ["today", "tomorrow", "tonight", "сегодня", "завтра", "היום", "מחר"].find((w) =>
    containsWord(value, w)
  );
  if (dayWord) return dayWord;
  return dueMatch ? dueMatch[0] : "";
}

function uniqueBySemantic(items = []) {
  const map = new Map();
  for (const item of items) {
    const text = String(item?.text || "").trim();
    if (!text) continue;
    const key = normalizeKey(text);
    if (!key) continue;

    let foundKey = null;
    for (const existingKey of map.keys()) {
      if (existingKey === key || existingKey.includes(key) || key.includes(existingKey)) {
        foundKey = existingKey;
        break;
      }
    }

    if (!foundKey) {
      map.set(key, {
        text,
        source: String(item?.source || item?.sourceLine || ""),
        dueDateText: String(item?.dueDateText || pickDueDateText(text))
      });
      continue;
    }

    const existing = map.get(foundKey);
    if (text.length > existing.text.length) existing.text = text;
    if (!existing.dueDateText) existing.dueDateText = String(item?.dueDateText || pickDueDateText(text));
    if (!existing.source) existing.source = String(item?.source || item?.sourceLine || "");
  }
  return Array.from(map.values());
}

function removeInfoOverlap(infoLines, actionItems, eventItems) {
  const blockers = [
    ...actionItems.map((x) => normalizeKey(x.text)),
    ...eventItems.map((x) => normalizeKey(x.text))
  ].filter(Boolean);

  return infoLines.filter((line) => {
    const key = normalizeKey(line);
    if (!key) return false;
    return !blockers.some((b) => key === b || key.includes(b) || b.includes(key));
  });
}

function forceEventIfTimed(item) {
  const text = String(item?.text || "");
  const timed =
    /\d{1,2}[:.]\d{2}|\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?/i.test(text) ||
    ["today", "tomorrow", "tonight", "сегодня", "завтра", "היום", "מחר"].some((w) => containsWord(text, w));
  return timed;
}

export function mergeExtraction({ preparseResult, confidenceReport, refinedResult }) {
  const baseline = Array.isArray(confidenceReport?.candidates) ? confidenceReport.candidates : [];
  const refined = refinedResult || {};

  const infoLines = [];
  const taskCandidates = [];
  const eventCandidates = [];

  for (const c of baseline) {
    if (c.candidateType === "task") {
      if (forceEventIfTimed(c)) {
        eventCandidates.push({ text: c.text, sourceLine: c.sourceLine });
      } else {
        taskCandidates.push({ text: c.text, sourceLine: c.sourceLine });
      }
      continue;
    }
    if (c.candidateType === "event") {
      eventCandidates.push({ text: c.text, sourceLine: c.sourceLine });
      continue;
    }
    infoLines.push(c.text);
  }

  const refinedInfo = Array.isArray(refined?.summary) ? refined.summary : [];
  const refinedTasks = Array.isArray(refined?.actionItems) ? refined.actionItems : [];
  const refinedEvents = Array.isArray(refined?.deadlines) ? refined.deadlines : [];

  infoLines.push(...refinedInfo.map((x) => String(x || "").trim()).filter(Boolean));
  taskCandidates.push(...refinedTasks);
  eventCandidates.push(...refinedEvents);

  const mergedActions = uniqueBySemantic(taskCandidates).map((x) => ({
    text: x.text,
    dueDateText: x.dueDateText || "",
    child: null,
    source: x.source || ""
  }));

  const mergedEvents = uniqueBySemantic(eventCandidates).map((x) => ({
    text: x.text,
    dueDateText: x.dueDateText || "",
    child: null,
    source: x.source || ""
  }));

  const summary = removeInfoOverlap(
    uniqueBySemantic(infoLines.map((text) => ({ text }))).map((x) => x.text),
    mergedActions,
    mergedEvents
  );

  return {
    summary,
    actionItems: mergedActions,
    deadlines: mergedEvents,
    bringBuyItems: [],
    clarificationQuestions: [],
    meta: {
      path: confidenceReport?.decision || "rule_only",
      confidenceAvg: confidenceReport?.confidenceAvg || 0,
      candidateCount: Array.isArray(preparseResult?.candidates) ? preparseResult.candidates.length : 0,
      uncertainCount: Array.isArray(confidenceReport?.uncertainCandidates)
        ? confidenceReport.uncertainCandidates.length
        : 0
    }
  };
}
