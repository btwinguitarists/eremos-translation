"use strict";
// Run after python3 site/build_site.py. Only Node built-ins are needed.
const {strict: assert} = require("node:assert");
const {createHash} = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {normalize, compare, difference} = require("./check.js");
const read = name => fs.readFileSync(path.join(__dirname, "../dist", name), "utf8");
const hash = data => createHash("sha256").update(data).digest("hex");

const raw = read("data/eremos-thai.json");
const {books, counts} = JSON.parse(raw);
const page = read("verify/index.html");
assert(page.includes('translate="no"') && page.includes('content="notranslate"'));
const [embedded, records] = JSON.parse(page.match(/id="data">([^<]+)<\/script>/)[1]);
assert.deepEqual(embedded, books);
assert.equal(records[0].sha256, hash(raw));
const index = JSON.parse(read("verify/editions.json"));
assert.deepEqual(index, records.map(({previous, ...info}) => info));
const [head, ...rows] = read("verify/verses.tsv").trimEnd().split("\n");
assert.equal(head, "# eremos-nfc-ws-v1\t" + hash(raw));
const fingerprints = new Map(rows.map(row => row.split("\t")));
assert.equal(fingerprints.size, counts.verses);
let total = 0, chapters = 0;
for (const book of books) {
  for (const chapter of book.chapters) {
    const api = JSON.parse(read("api/v1/" + book.usfm + "/" + chapter.chapter + ".json"));
    chapters++;
    assert.equal(api.verses.length, chapter.verses.length);
    const pairs = chapter.verses.map(({verse, text}, i) => {
      const key = [book.usfm, chapter.chapter, verse].join(".");
      assert.equal(String(api.verses[i].verse), String(verse));
      assert.equal(normalize(api.verses[i].text), normalize(text), key);
      assert.equal(hash(normalize(text)), fingerprints.get(key), key);
      total++;
      return [key, text];
    });
    assert.equal(compare(api.verses.map(v => v.text).join(" "), pairs, records).kind, "current");
  }
}
assert.equal(total, counts.verses);
console.log("Matched every API chapter and verse fingerprint", chapters, total);

const selected = [["A", "ข้าว"], ["B", "ค่ะ"]];
const editions = [{}, {previous: {A: "ข่าว"}}, {previous: {B: "ครับ"}}];
assert.equal(compare("ข้าว\nค่ะ", selected, editions).matches[0].exact, true);
assert.equal(compare("  ข้าว\t  ค่ะ  ", selected, editions).matches[0].exact, false);
assert.equal(compare("ข่าว ค่ะ", selected, editions).kind, "older");
assert.equal(compare("ข่าว ครับ", selected, editions).matches[0].edition, editions[2]);
for (const input of ["ข้าว ครับ", "ข้าวค่ะ", "ข้าว คะ", "ข้าว\u200b ค่ะ", "ข้าว ค่ะ!", "ข่าว", "\ufeffข้าว ค่ะ"]) {
  assert.equal(compare(input, selected, editions).kind, "different", input);
}
assert.equal(compare("  ", selected, editions), null);
for (const [a, b] of [["ข่าวค่ะ", "ข้าวค่ะ"], ["a", "aa"], ["x".repeat(40000), "y".repeat(5000)]]) {
  const diff = difference(a, b);
  for (const [i, text] of [a,b].entries()) assert.equal(diff[i].map(p => p.text).join(""), text);
  assert(diff.flat().some(p => p.changed));
}
console.log("Earlier releases, mixed editions, spacing, Thai tones, invisible edits and long text passed");
