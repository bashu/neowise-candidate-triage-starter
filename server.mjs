import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classify as mockClassify } from "./mock-ai.mjs";
import { triageRequest } from "./triage.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function logFailure(kind) {
  // Only the failure kind is logged: request text and model output may hold customer data.
  console.error(`triage: manual review required (${kind})`);
}

/**
 * Reads the request body and returns the request text,
 * or null when the body is not a JSON object with a non-blank string `text`.
 */
async function readRequestText(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }

  const text = body?.text;
  return typeof text === "string" && text.trim() ? text : null;
}

async function handleTriage(request, response, { classify, onFailure }) {
  const text = await readRequestText(request);
  if (text === null) return json(response, 400, { status: "invalid_input" });

  return json(response, 200, await triageRequest(text, { classify, onFailure }));
}

/**
 * Creates the HTTP server with the page and `POST /api/triage`. The server is not started:
 * call `listen()` on the result.
 */
export function createTriageServer({ classify = mockClassify, onFailure = logFailure } = {}) {
  return createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    try {
      await handleTriage(request, response, { classify, onFailure });
    } catch {
      json(response, 500, { status: "server_error" });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createTriageServer().listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
