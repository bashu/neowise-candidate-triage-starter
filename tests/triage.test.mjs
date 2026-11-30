import assert from "node:assert/strict";
import { test } from "node:test";
import { triageRequest } from "../triage.mjs";

const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };

function answerWith(raw) {
  return async () => raw;
}

test("usable answer is returned without extra model fields", async () => {
  const classify = answerWith(JSON.stringify({ topic: "pricing", draft: "Пришлём прайс.", score: 0.9 }));

  const result = await triageRequest("Сколько стоит?", { classify });

  assert.deepEqual(result, { status: "ready", topic: "pricing", draft: "Пришлём прайс." });
});

for (const [name, classify] of [
  ["rejected call", async () => { throw new Error("provider unavailable"); }],
  ["synchronous throw", () => { throw new Error("provider unavailable"); }],
]) {
  test(`model error falls back to manual review: ${name}`, async () => {
    const failures = [];

    const result = await triageRequest("text", { classify, onFailure: (kind) => failures.push(kind) });

    assert.deepEqual(result, MANUAL_REVIEW);
    assert.deepEqual(failures, ["model_error"]);
  });
}

for (const [name, raw] of [
  ["not JSON", "model output is not JSON"],
  ["not an object", JSON.stringify(["delivery", "draft"])],
  ["null", "null"],
  ["unknown topic", JSON.stringify({ topic: "refund", draft: "Вернём деньги." })],
  ["missing topic", JSON.stringify({ draft: "Ответ." })],
  ["blank draft", JSON.stringify({ topic: "other", draft: "  " })],
  ["non-string draft", JSON.stringify({ topic: "other", draft: 42 })],
  ["non-string output", { topic: "other", draft: "Ответ." }],
]) {
  test(`unusable answer falls back to manual review: ${name}`, async () => {
    const failures = [];

    const result = await triageRequest("text", { classify: answerWith(raw), onFailure: (kind) => failures.push(kind) });

    assert.deepEqual(result, MANUAL_REVIEW);
    assert.deepEqual(failures, ["invalid_answer"]);
  });
}

test("model timeout aborts the call and falls back to manual review", { timeout: 1_000 }, async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const failures = [];
  let signal;
  const classify = (text, options) => {
    signal = options.signal;
    return new Promise(() => {});
  };

  const pending = triageRequest("text", { classify, onFailure: (kind) => failures.push(kind) });
  context.mock.timers.tick(299);
  const abortedEarly = signal.aborted;
  context.mock.timers.tick(1);

  assert.equal(abortedEarly, false);
  assert.deepEqual(await pending, MANUAL_REVIEW);
  assert.equal(signal.aborted, true);
  assert.deepEqual(failures, ["timeout"]);
});
