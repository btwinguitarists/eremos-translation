"""Rebuild the passage history from the signed JSON snapshots in a full clone."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BUNDLE = "output/bundle/"
NAME = "eremos-thai.json"
SIGNER = "91CC37AFFDD9469EB1B55A2AE5ED837774A27153"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verses(bible):
    result = {}
    for book in bible["books"]:
        for chapter in book["chapters"]:
            for verse in chapter["verses"]:
                key = f"{book['usfm']}.{chapter['chapter']}.{verse['verse']}"
                if key in result or not verse["text"].strip():
                    raise ValueError(f"Duplicate or empty verse {key}")
                result[key] = verse["text"]
    if len(result) != bible["counts"]["verses"]:
        raise ValueError("Incorrect verse count")
    return result


def fingerprint(text):
    # Preserve Thai marks, numbers, punctuation, and meaningful word boundaries.
    # Python's str.split() also collapses four ASCII information separators.
    text = re.sub(r"[^\S\x1c-\x1f]+", " ", unicodedata.normalize("NFC", text))
    return sha(text.strip(" ").encode("utf-8"))


def exact_digest(text):
    return sha(json.dumps(text, sort_keys=True, ensure_ascii=False).encode("utf-8"))


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def snapshot(commit):
    def read(name):
        return git("show", f"{commit}:{BUNDLE}{name}")

    sums = read("SHA256SUMS")
    signature = read("SHA256SUMS.asc")
    with tempfile.TemporaryDirectory() as tmp:
        detached = Path(tmp) / "signature.asc"
        detached.write_bytes(signature)
        status = subprocess.check_output([
            "gpg", "--batch", "--no-auto-key-retrieve", "--status-fd=1",
            "--verify", str(detached), "-"
        ], input=sums).decode()
    valid = [s.split() for s in status.splitlines() if s.startswith("[GNUPG:] VALIDSIG ")]
    if len(valid) != 1 or valid[0][2] != SIGNER:
        raise ValueError(f"Unexpected signer in {commit}")
    signed = datetime.fromtimestamp(int(valid[0][4]), timezone.utc)
    data = read(NAME)
    digest = sha(data)
    if f"{digest}  {BUNDLE}{NAME}" not in sums.decode().splitlines():
        raise ValueError(f"Incorrect JSON checksum in {commit}")
    return {"commit": commit, "signed": signed.isoformat(), "sha256": digest,
            "manifest": sha(sums), "signature": sha(signature)}, verses(json.loads(data))


def history():
    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise ValueError("Full history required")
    revisions = git("log", "--format=%H", "--", BUNDLE + "SHA256SUMS").decode().split()
    newer = None
    records = []
    for revision in revisions:
        info, text = snapshot(revision)
        info["verses"] = exact_digest(text)
        if newer is not None:
            if text.keys() != newer.keys():
                raise ValueError("Verse numbering changed. Review the mapping before archiving.")
            info["previous"] = {k: v for k, v in text.items() if newer[k] != v}
        newer = text
        records.append(info)
    return records


if __name__ == "__main__":
    archive = HERE / "editions.json"
    generated = json.dumps(history(), ensure_ascii=False, indent=2) + "\n"
    if sys.argv[1:] == ["--write"]:
        archive.write_text(generated, encoding="utf-8")
    elif sys.argv[1:] or archive.read_text(encoding="utf-8") != generated:
        raise SystemExit("After committing a signed release, run python3 site/verify/editions.py --write")
    print("Verified all signed snapshots")
