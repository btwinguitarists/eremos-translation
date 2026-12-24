"""Build a self-contained, offline-capable checker. No Git, network or keys on the host."""
import base64
import hashlib
import json
from .editions import BUNDLE, HERE, NAME, ROOT, exact_digest, fingerprint, sha, verses


def build_verifier(dist):
    dest = dist / "verify"
    dest.mkdir(exist_ok=True)
    records = json.loads((HERE / "editions.json").read_bytes())
    latest = records[0]
    folder = ROOT / BUNDLE
    raw = (folder / NAME).read_bytes()
    if (sha(raw) != latest["sha256"]
            or sha((folder / "SHA256SUMS").read_bytes()) != latest["manifest"]
            or sha((folder / "SHA256SUMS.asc").read_bytes()) != latest["signature"]):
        # An unarchived release must never inherit a previous edition's date.
        print("Passage history needs a refresh. Run site/verify/editions.py --write")
        (dest / "index.html").write_text(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
            '<p lang="th">กำลังปรับปรุงข้อมูลฉบับแปล กรุณาลองใหม่ภายหลัง</p>'
            '<p>Edition history is being updated. Please try again later.</p>'
            '<a href="/data/">ดาวน์โหลด · Downloads</a>', encoding="utf-8")
        return

    bible = json.loads(raw)
    text = verses(bible)
    for record in records:
        text.update(record.get("previous", {}))
        if exact_digest(text) != record["verses"]:
            raise ValueError("Incorrect archived verses for " + record["commit"])

    # Each archive entry points to an immutable source and its original signature.
    index = [{k: v for k, v in row.items() if k != "previous"} for row in records]
    (dest / "editions.json").write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")
    with (dest / "verses.tsv").open("w", encoding="utf-8", newline="\n") as out:
        out.write(f"# eremos-nfc-ws-v1\t{latest['sha256']}\n")
        for key, value in verses(bible).items():
            out.write(f"{key}\t{fingerprint(value)}\n")

    script = (HERE / "check.js").read_text(encoding="utf-8")
    page = (HERE / "index.html").read_text(encoding="utf-8")
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    payload = json.dumps([bible["books"], records], ensure_ascii=False, separators=(",", ":"))
    page = page.replace("{{HASH}}", digest).replace("{{JS}}", script)
    page = page.replace("{{DATA}}", payload.replace("<", r"\u003c"))
    (dest / "index.html").write_text(page, encoding="utf-8")
