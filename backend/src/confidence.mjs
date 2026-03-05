function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function mentionChild(text, childNames) {
  const line = String(text || "").toLowerCase();
  return (Array.isArray(childNames) ? childNames : []).some((name) => {
    const n = String(name || "").trim().toLowerCase();
    return n && line.includes(n);
  });
}

function scoreCandidate(candidate, childNames = []) {
  const signals = candidate?.signals || {};
  const text = String(candidate?.text || "");
  const words = text.split(/\s+/).filter(Boolean).length;
  let score = 0.45;

  if (candidate?.candidateType === "task" || candidate?.candidateType === "event") score += 0.2;
  if (signals.hasActionVerb) score += 0.14;
  if (signals.hasTime || signals.hasDate || signals.hasDayWord) score += 0.14;
  if (signals.hasEventVerb) score += 0.08;
  if (words >= 3 && words <= 20) score += 0.08;
  if (words < 3 || words > 28) score -= 0.12;
  if (signals.hasQuestion) score -= 0.1;
  if (candidate?.repeatCount > 1) score += 0.06;
  if (mentionChild(text, childNames)) score += 0.08;

  const ambiguous = /\b(всем|everyone|כולם)\b/i.test(text) && !signals.hasActionVerb && !signals.hasEventVerb;
  const mixedIntent =
    signals.hasActionVerb &&
    (signals.hasEventVerb || signals.hasTime || signals.hasDate || signals.hasDayWord) &&
    /[,]|\\b(и|and|ו)\\b/i.test(text);
  if (mixedIntent) score -= 0.18;
  if (ambiguous) score -= 0.15;

  const confidence = clamp(score);
  const needsRefine = confidence < 0.72 || ambiguous || mixedIntent;
  return {
    ...candidate,
    confidence,
    needsRefine
  };
}

export function scoreConfidence(preparseResult, opts = {}) {
  const childNames = Array.isArray(opts.childNames) ? opts.childNames : [];
  const candidates = Array.isArray(preparseResult?.candidates) ? preparseResult.candidates : [];
  const scored = candidates.map((c) => scoreCandidate(c, childNames));

  const uncertainCandidates = scored.filter((c) => c.needsRefine);
  const confidentCandidates = scored.filter((c) => !c.needsRefine);
  const avg = scored.length
    ? scored.reduce((sum, c) => sum + c.confidence, 0) / scored.length
    : 1;

  const decision = uncertainCandidates.length === 0 && avg >= 0.74 ? "rule_only" : "llm_refine";

  return {
    decision,
    confidenceAvg: Number(avg.toFixed(4)),
    candidates: scored,
    uncertainCandidates,
    confidentCandidates
  };
}
