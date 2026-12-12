import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { CLAIM, parseInput, parseResult } from "./worker/index.js";

function db() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(
    readFileSync(new URL("./worker/schema.sql", import.meta.url), "utf8"),
  );
  return sql;
}
test("a single SQL write enforces the shared and individual limits and resets at UTC midnight", () => {
  const sql = db();
  const claim = sql.prepare(CLAIM);
  const reserve = (network, day = "2026-12-12") => claim.get(day, network);
  for (let i = 0; i < 3; i++) assert.ok(reserve("shared"));
  assert.equal(reserve("shared"), undefined);
  for (let i = 0; i < 97; i++) assert.ok(reserve(String(i)));
  assert.equal(reserve("last"), undefined);
  assert.ok(reserve("shared", "2026-12-13"));
  sql.close();
});
test("reject unauthorised origins, invalid images and oversize input before charging quota", async () => {
  const headers = {
    Origin: "https://clipkit.chirripo.studio",
    "CF-Connecting-IP": "192.0.2.1",
    "Content-Type": "application/json",
  };
  const request = (headers, body) =>
    new Request("https://example.test/analyze", {
      method: "POST",
      headers,
      body,
    });
  assert.equal(
    (
      await worker.fetch(
        request({ ...headers, Origin: "https://example.org" }, "{}"),
        {},
      )
    ).status,
    403,
  );
  assert.equal((await worker.fetch(request(headers, "{}"), {})).status, 400);
  assert.equal(
    (await worker.fetch(request(headers, "x".repeat(300000)), {})).status,
    413,
  );
  assert.throws(() =>
    parseInput({ image: "https://example.org", duration: 4 }),
  );
});
test("malformed answers never replace the local prompt", () => {
  assert.throws(() => parseResult(""));
  assert.throws(() => parseResult('{"analysis":"ok","prompt":""}'));
  assert.deepEqual(
    parseResult(
      '{"analysis":"Corte directo","prompt":"Creá dos planos.","extra":true}',
    ),
    { analysis: "Corte directo", prompt: "Creá dos planos." },
  );
});
test("AI prompts preserve measured cut times even when the model omits them", async () => {
  const { withTiming } = await import("./worker/index.js");
  const prompt = withTiming("Usá planos detalle.", {
    duration: 12,
    cuts: [
      [3.08, "cut"],
      [6, "cut"],
      [11, "fade-out"],
    ],
  });
  assert.match(prompt, /3.08 s/);
  assert.match(prompt, /11 s/);
  assert.match(prompt, /12 s/);
});
