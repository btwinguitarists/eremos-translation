"use strict";

function normalize(text) {
  // Unicode White_Space excludes zero-width characters, including U+FEFF.
  return text.normalize("NFC").replace(/\p{White_Space}+/gu, " ").replace(/^ | $/g, "");
}

function compare(passage, selected, editions) {
  const input = normalize(passage);
  if (!input) return null;
  const verses = new Map(selected);
  const current = [...verses.values()].join("\n");
  const matches = [];
  for (const edition of editions) {
    for (const key of verses.keys()) {
      if (Object.hasOwn(edition.previous || {}, key)) verses.set(key, edition.previous[key]);
    }
    const reference = [...verses.values()].join("\n");
    if (input === normalize(reference)) {
      matches.push({edition, exact: passage === reference});
    }
  }
  const kind = !matches.length ? "different" :
    matches[0].edition === editions[0] ? "current" : "older";
  return {kind, current, matches};
}

// Keep combining marks attached. Bound work on long pasted chapters.
function difference(left, right) {
  const segmenter = typeof Intl.Segmenter === "function" &&
    new Intl.Segmenter("th", {granularity: "grapheme"});
  const split = s => segmenter ? Array.from(segmenter.segment(s), part => part.segment) : Array.from(s);
  const a = split(normalize(left)), b = split(normalize(right));
  let start = 0, x = a.length, y = b.length;
  while (start < x && start < y && a[start] === b[start]) start++;
  while (x > start && y > start && a[x-1] === b[y-1]) { x--; y--; }
  const sameA = new Set(), sameB = new Set();
  if ((x-start+1) * (y-start+1) <= 500000 && x > start && y > start) {
    // Longest common subsequence for short edits. For long ones mark the changed span.
    const table = Array.from({length: x-start+1}, () => new Uint32Array(y-start+1));
    for (let i = x-1; i >= start; i--) {
      for (let j = y-1; j >= start; j--) {
        const r = i-start, c = j-start;
        table[r][c] = a[i] === b[j] ? 1 + table[r+1][c+1] :
          Math.max(table[r+1][c], table[r][c+1]);
      }
    }
    let i = start, j = start;
    while (i < x && j < y) {
      if (a[i] === b[j]) { sameA.add(i++); sameB.add(j++); }
      else if (table[i-start+1][j-start] >= table[i-start][j-start+1]) i++;
      else j++;
    }
  }
  function runs(chars, stop, same) {
    const parts = [];
    chars.forEach((char, i) => {
      const changed = i >= start && i < stop && !same.has(i);
      if (!parts.length || parts.at(-1).changed !== changed) parts.push({changed, text: ""});
      parts.at(-1).text += char;
    });
    return parts;
  }
  return [runs(a, x, sameA), runs(b, y, sameB)];
}

function setup() {
  const id = key => document.getElementById(key);
  const [books, editions] = JSON.parse(id("data").textContent);
  const book = id("book"), chapter = id("chapter"), start = id("start"), end = id("end");
  const result = id("result"), passage = id("passage");
  let english = false;
  try { english = localStorage.getItem("eremos.lang") === "en"; } catch {}
  const tr = (th, en) => english ? en : th;
  const date = edition => {
    const timestamp = new Date(edition.signed);
    return new Intl.DateTimeFormat(tr("th-TH-u-ca-gregory", "en-GB"), {
      timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short"
    }).format(timestamp);
  };
  function add(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function options(control, values, label, selected) {
    control.replaceChildren(...values.map(value => new Option(label(value), value)));
    if (values.includes(selected)) control.value = selected;
  }
  const activeBook = () => books.find(b => b.usfm === book.value);
  const activeChapter = () => activeBook().chapters.find(c => c.chapter === +chapter.value);
  function setEnd() {
    options(end, activeChapter().verses.map(v => v.verse).filter(n => n >= +start.value), String);
  }
  function setStart() {
    options(start, activeChapter().verses.map(v => v.verse), String);
    setEnd();
  }
  function setChapters() {
    options(chapter, activeBook().chapters.map(c => c.chapter), String);
    setStart();
  }
  function show() {
    const chosen = activeChapter().verses.filter(v => v.verse >= +start.value && v.verse <= +end.value);
    const selected = chosen.map(v => [book.value + "." + chapter.value + "." + v.verse, v.text]);
    const check = compare(passage.value, selected, editions);
    result.replaceChildren();
    result.hidden = false;
    result.dataset.kind = check?.kind || "";
    if (!check) {
      add(result, "p", tr("กรุณาวางข้อความก่อนเปรียบเทียบ", "Paste a passage to compare."));
      return;
    }
    const {kind, current, matches} = check;
    const range = start.value === end.value ? start.value : start.value + "–" + end.value;
    add(result, "small", book.selectedOptions[0].text + " " + chapter.value + ":" + range);
    const titles = {
      current: tr("ตรงกับฉบับล่าสุดในชุดนี้", "Matches the latest edition in this archive"),
      older: tr("ตรงกับฉบับก่อนหน้า", "Matches an earlier edition"),
      different: tr("ข้อความต่างกัน", "The text differs")
    };
    add(result, "h2", titles[kind]);
    if (matches.length) {
      add(result, "p", matches.map(m => date(m.edition)).join(" · "));
      add(result, "small", matches[0].exact ?
        tr("ตรงทุกตัวอักษรกับฉบับแรกในรายการนี้", "Exact match with the first edition listed above.") :
        tr("ตรงกันเมื่อปรับรูปแบบยูนิโคด ช่องว่าง และการขึ้นบรรทัดใหม่", "Matches after standardizing Unicode, spacing and line breaks."));
    } else {
      add(result, "p", tr("ไม่ตรงกับฉบับใดในชุดนี้ ลองตรวจเลขข้อ ช่องว่าง และเครื่องหมายวรรคตอน",
        "No edition here matches. Check the reference, spaces and punctuation."));
    }
    if (kind !== "current") {
      const rows = difference(passage.value, current);
      const labels = [tr("ข้อความที่วาง", "Your text"), tr("ฉบับเอเรโมส", "Eremos") + " · " + date(editions[0])];
      rows.forEach((parts, i) => {
        add(result, "h3", labels[i]);
        const line = add(result, "div", "");
        line.className = "text";
        line.lang = "th";
        for (const part of parts) {
          // Make otherwise invisible edits legible without modifying the comparison.
          if (!part.changed) line.append(part.text);
          else add(line, "mark", part.text.replace(/\p{Cf}/gu, ch => "[U+" + ch.codePointAt(0).toString(16).toUpperCase() + "]").replace(/ /g, "␣"));
        }
      });
    }
  }
  function localize() {
    document.documentElement.lang = tr("th", "en");
    id("language").textContent = tr("English", "ไทย");
    for (const node of document.querySelectorAll("[data-en]")) {
      node.dataset.th ??= node.textContent;
      node.textContent = tr(node.dataset.th, node.dataset.en);
    }
    options(book, books.map(b => b.usfm), code => {
      const b = books.find(item => item.usfm === code);
      return tr(b.name_th, b.name_en);
    }, book.value || "JHN");
    id("history").textContent = tr("คลังฉบับแปล", "Edition archive") + " · " + date(editions[0]);
    id("editions").replaceChildren();
    for (const edition of editions) {
      const li = add(id("editions"), "li", date(edition));
      const base = "https://raw.githubusercontent.com/btwinguitarists/eremos-translation/" + edition.commit + "/output/bundle/";
      const links = add(li, "div", "");
      for (const [file, label] of [["eremos-thai.json", "JSON"], ["SHA256SUMS", "SHA-256"], ["SHA256SUMS.asc", tr("ลายเซ็น", "Signature")]]) {
        if (links.childNodes.length) links.append(" · ");
        add(links, "a", label).href = base + file;
      }
    }
    if (!result.hidden) show();
  }
  localize();
  setChapters();
  id("language").onclick = () => { english = !english; localize(); };
  book.onchange = setChapters;
  chapter.onchange = setStart;
  start.onchange = setEnd;
  function reset() { result.hidden = true; result.replaceChildren(); }
  id("checker").oninput = reset;
  id("checker").onchange = reset;
  id("clear").onclick = () => { passage.value = ""; reset(); passage.focus(); };
  id("checker").onsubmit = event => {
    event.preventDefault();
    show();
    result.focus();
  };
  if (location.protocol === "file:") {
    id("offline").hidden = true;
    document.querySelector("header a").href = "https://bible.eremosapp.com/";
    document.querySelector("footer a:last-child").href = "https://bible.eremosapp.com/data/";
  }
  document.querySelector(".primary").disabled = false;
}

if (typeof document !== "undefined") setup();
if (typeof module !== "undefined") module.exports = {normalize, compare, difference};
