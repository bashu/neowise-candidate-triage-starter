import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createTriageServer } from "../server.mjs";

const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };

const failures = [];
const server = createTriageServer({ onFailure: (kind) => failures.push(kind) });
let triageUrl;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  triageUrl = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

async function postTriage(body) {
  const response = await fetch(triageUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  return { status: response.status, body: await response.json() };
}

for (const [name, body] of [
  ["malformed JSON", "{\"text\":"],
  ["not an object", JSON.stringify("Где мой заказ?")],
  ["missing text", JSON.stringify({})],
  ["empty text", JSON.stringify({ text: "" })],
  ["blank text", JSON.stringify({ text: " \n\t" })],
  ["non-string text", JSON.stringify({ text: 42 })],
]) {
  test(`invalid input is rejected: ${name}`, async () => {
    failures.length = 0;

    const reply = await postTriage(body);

    assert.deepEqual(reply, { status: 400, body: { status: "invalid_input" } });
    assert.deepEqual(failures, []);
  });
}

for (const [marker, kind] of [
  ["[error]", "model_error"],
  ["[bad-json]", "invalid_answer"],
  ["[bad-topic]", "invalid_answer"],
  ["[empty-draft]", "invalid_answer"],
]) {
  test(`model failure ${marker} falls back to manual review`, async () => {
    failures.length = 0;

    const reply = await postTriage(JSON.stringify({ text: `Где мой заказ? ${marker}` }));

    assert.deepEqual(reply, { status: 200, body: MANUAL_REVIEW });
    assert.deepEqual(failures, [kind]);
  });
}

test("usable model answer is returned as ready", async () => {
  const reply = await postTriage(JSON.stringify({ text: "Когда будет доставка?" }));

  assert.deepEqual(reply, {
    status: 200,
    body: { status: "ready", topic: "delivery", draft: "Спасибо за обращение. Уточним детали заявки." },
  });
});
