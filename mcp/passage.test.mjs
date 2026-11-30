import assert from "node:assert/strict";
import test from "node:test";
import worker from "./src/worker.js";

const page = "https://bible.eremosapp.com/th/psalms/23.html";
const verses = [1, 2, 3, 4, 5, 6].map(n => ({ verse: String(n), text: "verse " + n }));
globalThis.caches = { default: { match: async () => Response.json({ page, verses }) } };

async function retrieve(reference) {
  const request = new Request("https://example.org/mcp", {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "get_passage", arguments: { reference } } }),
  });
  const response = await worker.fetch(request, {}, {});
  return (await response.json()).result;
}

test("Thai digits and an en dash select exactly the requested verses", async () => {
  const result = await retrieve("สดุดี ๒๓:๔–๕");
  assert.equal(result.isError, undefined);
  assert.match(result.content[0].text, /\n4 verse 4\n5 verse 5\n\n/);
  assert.ok(result.content[0].text.includes(page + "#v4"));
});

test("a whole chapter includes the first and last verse", async () => {
  const result = await retrieve("Psalm 23");
  assert.equal(result.isError, undefined);
  for (const v of verses) assert.ok(result.content[0].text.includes(v.verse + " " + v.text + "\n"));
});

test("a nonexistent verse or incomplete range cannot return a successful quotation", async () => {
  for (const reference of ["Psalm 23:0", "Psalm 23:4-99", "Psalm 23:99", "Psalm 23:5-4"]) {
    const result = await retrieve(reference);
    assert.equal(result.isError, true, reference);
    assert.doesNotMatch(result.content[0].text, /\n\d+ verse /);
  }
});

test("Thai chapter and verse words preserve range boundaries", async () => {
  for (const reference of ["สดุดี บทที่ ๒๓ ข้อ ๔ ถึงข้อ ๕", "สดุดีบท23ข้อที่4–5"]) {
    const result = await retrieve(reference);
    assert.equal(result.isError, undefined);
    assert.match(result.content[0].text, /\n4 verse 4\n5 verse 5\n\n/);
  }
  assert.equal((await retrieve("สดุดี บทที่ 23 ข้อ 4 ถึง 99")).isError, true);
});
