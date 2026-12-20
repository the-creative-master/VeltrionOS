/**
 * Veltrion AI — preferences that survive a reload.
 *
 * Kept apart from the OS settings object on purpose: the model choice, the
 * persona and the sampling knobs belong to the assistant, not to the desktop,
 * and a "reset Veltrion" should not take somebody's temperature with it.
 */
import { AI_MODELS, DEFAULT_MODEL_ID, DEFAULT_VISION_ID, PERSONA_BY_ID, PERSONAS, VISION_MODELS } from "./models.js";

const KEY = "veltrion.ai.v1";

export const AI_DEFAULTS = {
  modelId: DEFAULT_MODEL_ID,
  personaId: PERSONAS[0].id,
  temperature: 0.7,
  maxTokens: 420,
  showThinking: false,
  grounding: true,
  visionId: DEFAULT_VISION_ID,
};

export function readAiPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    return {
      ...AI_DEFAULTS,
      ...raw,
      modelId: AI_MODELS.some((model) => model.id === raw.modelId) ? raw.modelId : AI_DEFAULTS.modelId,
      personaId: PERSONA_BY_ID[raw.personaId] ? raw.personaId : AI_DEFAULTS.personaId,
      visionId: VISION_MODELS.some((model) => model.id === raw.visionId) ? raw.visionId : AI_DEFAULTS.visionId,
    };
  } catch {
    return { ...AI_DEFAULTS };
  }
}

export function writeAiPrefs(patch) {
  const next = { ...readAiPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode, full quota — the session still works */
  }
  return next;
}

/** Conversations are a session thing; one tab, one chat, gone when closed. */
export const AI_CHAT_KEY = "veltrion.ai.chat.v1";

export function readChat() {
  try {
    const raw = JSON.parse(localStorage.getItem(AI_CHAT_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((message) => message?.role && typeof message.content === "string") : [];
  } catch {
    return [];
  }
}

export function writeChat(messages) {
  try {
    localStorage.setItem(AI_CHAT_KEY, JSON.stringify(messages.slice(-40)));
  } catch {
    /* ignore */
  }
}

export function clearChat() {
  try {
    localStorage.removeItem(AI_CHAT_KEY);
  } catch {
    /* ignore */
  }
}

/** Which cache buckets hold model weights, and how big they are. */
export async function weightCacheReport() {
  const report = { supported: typeof caches !== "undefined", entries: [], bytes: 0 };
  if (!report.supported) return report;
  try {
    const names = await caches.keys();
    for (const name of names) {
      if (!/transformers|huggingface|onnx|model/i.test(name)) continue;
      const cache = await caches.open(name);
      const requests = await cache.keys();
      let bytes = 0;
      for (const request of requests) {
        const response = await cache.match(request);
        const length = Number(response?.headers?.get("content-length") || 0);
        bytes += Number.isFinite(length) ? length : 0;
      }
      report.entries.push({ name, files: requests.length, bytes });
      report.bytes += bytes;
    }
  } catch {
    /* storage API refused; the report simply stays empty */
  }
  return report;
}

export async function clearWeights() {
  if (typeof caches === "undefined") return 0;
  let removed = 0;
  const names = await caches.keys();
  for (const name of names) {
    if (!/transformers|huggingface|onnx|model/i.test(name)) continue;
    if (await caches.delete(name)) removed += 1;
  }
  return removed;
}
