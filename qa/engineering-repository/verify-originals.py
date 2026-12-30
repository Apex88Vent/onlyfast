"""Verify supplied local PDF bytes and physical page references without printing reference text."""
import argparse
import collections
import hashlib
import io
import json
import re
import sys
import unicodedata
from pathlib import Path

from pypdf import PdfReader


def normalized(value):
    value = unicodedata.normalize("NFKC", value).casefold()
    return re.sub(r"[^\w]+", " ", value).strip()


def check(library, manifest):
    local = collections.defaultdict(list)
    for path in library.rglob("*"):
        if path.is_file() and path.suffix.casefold() == ".pdf":
            local[hashlib.sha256(path.read_bytes()).hexdigest()].append(path)

    refs = collections.defaultdict(list)
    for entry in manifest["references"]:
        refs[entry["sha256"]].append(entry)
    counts = collections.Counter(
        local_files=sum(map(len, local.values())), local_distinct_hashes=len(local),
        local_unlisted_hashes=len(set(local) - {source["sha256"] for source in manifest["sources"]})
    )
    issues = []
    for source in manifest["sources"]:
        sha = source["sha256"]
        if sha not in local:
            issues.append({"work": source["work"], "issue": "missing-file"})
            continue
        counts["matched_hash"] += 1
        if source["canonical"]:
            counts["matched_canonical_hash"] += 1
        try:
            payload = local[sha][0].read_bytes()
            if hashlib.sha256(payload).hexdigest() != sha:
                raise ValueError("File changed during inspection")
            pdf = PdfReader(io.BytesIO(payload), strict=False)
            if len(pdf.pages) != source["pages"]:
                issues.append({"work": source["work"], "issue": "page-count-differs", "actual": len(pdf.pages)})
            else:
                counts["verified_page_count"] += 1
            by_page = collections.defaultdict(list)
            for ref in refs[sha]:
                by_page[ref["page"]].append(ref)
            for page, references in by_page.items():
                try:
                    body = normalized(pdf.pages[page - 1].extract_text() or "")
                except Exception as exc:
                    body = ""
                    issues.append({"work": source["work"], "page": page, "issue": type(exc).__name__})
                for ref in references:
                    anchor = normalized(ref["anchor"])
                    if anchor and anchor in body:
                        counts["original_text_anchor"] += 1
                    else:
                        counts["needs_visual_or_ocr_review"] += 1
                        issues.append({"work": source["work"], "page": page, "draft": ref["id"],
                                       "issue": "anchor-not-confirmed-in-fresh-text"})
        except Exception as exc:
            issues.append({"work": source["work"], "issue": type(exc).__name__})
    return {"counts": dict(counts), "issues": issues}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("library", type=Path)
    args = parser.parse_args()
    print(json.dumps(check(args.library, json.load(sys.stdin)), indent=2))
