"""Private page extraction. Raw text goes to the trusted importer process over stdout."""
import io
import json
import sys
from pathlib import Path

from pypdf import PdfReader


def main():
    reader = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=False)
    if reader.is_encrypted or not 1 <= len(reader.pages) <= 5000:
        raise ValueError("Encrypted PDF or unsupported page count")
    ocr_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    labels = reader.page_labels
    result = []
    for index, page in enumerate(reader.pages, start=1):
        ocr_file = ocr_dir / f"{index}.txt" if ocr_dir else None
        ocr = bool(ocr_file and ocr_file.is_file())
        body = ocr_file.read_text(encoding="utf-8") if ocr else page.extract_text() or ""
        result.append({"body": body, "label": labels[index - 1], "ocr": ocr})
    json.dump(result, sys.stdout, ensure_ascii=True)


if __name__ == "__main__":
    main()
