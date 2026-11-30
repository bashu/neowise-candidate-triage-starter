export const MODEL_TIMEOUT_MS = 300;

const TOPICS = new Set(["delivery", "pricing", "other"]);

class ModelTimeoutError extends Error {}

function createManualReview() {
  return { status: "manual_review", topic: null, draft: null };
}

/**
 * Checks the raw model output and returns only the fields the API exposes,
 * or null when the output cannot be shown to the manager.
 */
function parseModelAnswer(raw) {
  if (typeof raw !== "string") return null;

  let answer;
  try {
    answer = JSON.parse(raw);
  } catch {
    return null;
  }

  if (answer === null || typeof answer !== "object" || Array.isArray(answer)) return null;
  if (!TOPICS.has(answer.topic)) return null;
  if (typeof answer.draft !== "string" || !answer.draft.trim()) return null;

  return { topic: answer.topic, draft: answer.draft };
}

async function callModel(text, classify, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ModelTimeoutError());
    }, timeoutMs);
  });

  try {
    // The race keeps the wait bounded even if the model ignores the abort signal.
    const answer = (async () => classify(text, { signal: controller.signal }))();
    return await Promise.race([answer, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the model for the topic and a reply draft for the request text.
 *
 * Returns `{status: "ready", topic, draft}` for a usable answer. On timeout,
 * model error or unusable answer returns `{status: "manual_review", topic: null, draft: null}`
 * and passes the failure kind (`timeout`, `model_error`, `invalid_answer`) to `onFailure`.
 */
export async function triageRequest(text, { classify, timeoutMs = MODEL_TIMEOUT_MS, onFailure = () => {} }) {
  let raw;
  try {
    raw = await callModel(text, classify, timeoutMs);
  } catch (error) {
    onFailure(error instanceof ModelTimeoutError ? "timeout" : "model_error");
    return createManualReview();
  }

  const answer = parseModelAnswer(raw);
  if (!answer) {
    onFailure("invalid_answer");
    return createManualReview();
  }

  return { status: "ready", ...answer };
}
