from __future__ import annotations

import argparse
import json
import logging
import re
from pathlib import Path

from pypdf import PdfReader


logging.getLogger("pypdf").setLevel(logging.ERROR)


def page_metrics(text: str) -> dict[str, object]:
    normalized = re.sub(r"\s+", " ", text).strip()
    character_count = len(normalized)
    alphanumeric_count = sum(character.isalnum() for character in normalized)
    alphanumeric_ratio = alphanumeric_count / max(character_count, 1)

    if character_count == 0:
        quality_status = "empty"
    elif character_count < 120:
        quality_status = "sparse"
    elif alphanumeric_ratio < 0.35:
        quality_status = "low_quality"
    else:
        quality_status = "textual"

    return {
        "characterCount": character_count,
        "alphanumericRatio": round(alphanumeric_ratio, 6),
        "qualityStatus": quality_status,
    }


def open_reader(pdf_path: Path) -> PdfReader:
    reader = PdfReader(str(pdf_path), strict=False)
    if reader.is_encrypted:
        result = reader.decrypt("")
        if result == 0:
            raise RuntimeError("PDF is encrypted and cannot be opened without a password")
    return reader


def inspect_pdf(pdf_path: Path) -> None:
    reader = open_reader(pdf_path)
    quality_counts = {"textual": 0, "sparse": 0, "empty": 0, "low_quality": 0}
    total_characters = 0

    for page in reader.pages:
        text = page.extract_text() or ""
        metrics = page_metrics(text)
        quality_counts[str(metrics["qualityStatus"])] += 1
        total_characters += int(metrics["characterCount"])

    sparse_pages = quality_counts["sparse"] + quality_counts["empty"] + quality_counts["low_quality"]
    print(
        json.dumps(
            {
                "pageCount": len(reader.pages),
                "textualPages": quality_counts["textual"],
                "sparsePages": sparse_pages,
                "emptyPages": quality_counts["empty"],
                "lowQualityPages": quality_counts["low_quality"],
                "textCharacterCount": total_characters,
                "requiresOcr": sparse_pages > 0,
            },
            ensure_ascii=False,
        )
    )


def extract_pdf(pdf_path: Path, output_path: Path) -> None:
    reader = open_reader(pdf_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with output_path.open("w", encoding="utf-8", newline="\n") as output:
        for page_number, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").replace("\x00", "")
            metrics = page_metrics(text)
            output.write(
                json.dumps(
                    {
                        "pageNumber": page_number,
                        "text": text,
                        **metrics,
                    },
                    ensure_ascii=False,
                )
            )
            output.write("\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    subparsers = parser.add_subparsers(dest="command", required=True)

    inspect_parser = subparsers.add_parser("inspect")
    inspect_parser.add_argument("pdf", type=Path)

    extract_parser = subparsers.add_parser("extract")
    extract_parser.add_argument("pdf", type=Path)
    extract_parser.add_argument("output", type=Path)

    args = parser.parse_args()

    if args.command == "inspect":
        inspect_pdf(args.pdf)
    else:
        extract_pdf(args.pdf, args.output)


if __name__ == "__main__":
    main()
