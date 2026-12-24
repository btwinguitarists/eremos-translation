# Check a passage

The Eremos Thai Bible is a gift to the Thai church. You may copy, print, sell,
share or adapt it without permission or attribution under [CC0](../../LICENSE).
If you change the wording, please give your edition its own name. You are welcome
to say it was adapted from Eremos. This request adds no condition to CC0.

Select a book and a range within one chapter, then paste plain Thai text.
Leave out headings, verse labels and notes. Separate verses with a space or a
line break. A match identifies wording in the selected verses of one or more
archived drafts. It says nothing about the rest of a copy, the publisher, or
the accuracy of a translation. Earlier editions remain valid records.

## Using the checker offline

Choose **Save for offline use** and open the saved HTML in a browser.
The file includes all verse comparisons as of the displayed date. Download
it again after a new release. The passage stays in the browser. The external
links for downloading editions and reading documentation require a connection.

## How to check the source independently

The archive covers signed whole-Bible JSON downloads, starting in October 2026.
It includes distinct signing dates even when the verse text is identical.
For any entry, download the JSON, checksum list and signature together.
Verify the list with the [maintainer's key](../../output/bundle/README.md)
and compare the JSON digest with its entry.

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
shasum -a 256 eremos-thai.json
grep '  output/bundle/eremos-thai.json$' SHA256SUMS
```

The browser compares text locally against data embedded in the page. The
page and its derived indexes are convenient comparisons, not separately signed
editions. For independent verification, start with a trusted signing key
and the signed download. Build from a full clone to reproduce the comparison.

- `/verify/editions.json` lists source commits, signature times in UTC and SHA-256
  digests for the JSON, checksum list and detached signature.
- `/verify/verses.tsv` is a convenience index for the latest archived text.
  The first line identifies the normalization version and source JSON SHA-256.
  Each remaining line contains a USFM book code, chapter and verse joined by
  dots, a tab and the lowercase SHA-256 of the normalized UTF-8 verse text.
  Compare the complete set of references to detect missing or extra verses.
- `eremos-nfc-ws-v1` uses Unicode NFC, replaces runs of Unicode White_Space with
  one ASCII space and strips outer spaces. Preserve Thai marks, punctuation,
  brackets and zero-width characters. Only the verse text is compared.
  The browser joins verses with a newline before normalizing a selected range.
  It compares each complete range to one edition at a time. Highlighting is a
  reading aid. Long differences may be grouped.

## Maintaining the archive

After committing the normal signed bundle on a release branch, run the following
with a full Git history and the trusted public key in GnuPG.

```sh
python3 site/verify/editions.py --write
python3 site/verify/editions.py
python3 site/build_site.py
node site/verify/test.js
node --test mcp/passage.test.mjs
```

Commit the regenerated `site/verify/editions.json` alongside that release.
The generator checks signatures against the pinned fingerprint, validates
each JSON digest and records only the changes needed to recover earlier verses.
It stops if the verse numbering changes. The static build checks the exact
verse content of every reconstructed edition. An unarchived bundle displays
an update notice on the checker while the existing reader and feeds continue
to build. The passage test fails until the archive is refreshed.
