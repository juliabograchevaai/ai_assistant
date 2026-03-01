const GRAPH_API_VERSION = process.env.WHATSAPP_GRAPH_VERSION || "v21.0";
const GRAPH_BASE_URL = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`${name} is not set`);
  }
  return value.trim();
}

export function isWhatsAppConfigured() {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

export async function sendWhatsAppText({ to, text }) {
  if (!to || !String(to).trim()) throw new Error("Missing recipient phone");
  if (!text || !String(text).trim()) throw new Error("Missing text");

  const accessToken = getRequiredEnv("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = getRequiredEnv("WHATSAPP_PHONE_NUMBER_ID");

  const response = await fetch(`${GRAPH_BASE_URL}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: String(to).trim(),
      type: "text",
      text: {
        body: String(text)
      }
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = payload?.error?.message || `WhatsApp send failed with ${response.status}`;
    throw new Error(reason);
  }

  return payload;
}

export function extractIncomingTextMessages(payload) {
  if (!payload || typeof payload !== "object") return [];
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  const messages = [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      const incoming = Array.isArray(value?.messages) ? value.messages : [];
      for (const message of incoming) {
        if (message?.type !== "text") continue;
        const text = String(message?.text?.body || "").trim();
        const from = String(message?.from || "").trim();
        if (!text || !from) continue;
        messages.push({
          from,
          text,
          timestamp: message?.timestamp || null,
          messageId: message?.id || null
        });
      }
    }
  }

  return messages;
}
