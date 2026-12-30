"""Offline, deliberately non-publishable PDF redaction candidate.

Only recognized identifiers are masked. No absence-of-PII claim is made.
The output must be reviewed visually on every page, including photographs,
signatures, handwritten text, indirect identifiers and OCR failures.
No uploads, no database writes, no publishing and no original modification.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path

import pymupdf as fitz
from PIL import Image, ImageDraw

PATTERNS = (
    re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}[- ]?\d{2}\b"),
    re.compile(r"\b\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}\b"),
    re.compile(r"\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b"),
    re.compile(r"[\w.%+-]+\s*@\s*[\w.-]+\.[a-z]{2,}", re.I),
    re.compile(r"\b(?:\+?55\s*)?\(?\d{2}\)?\s*\d{4,5}[- ]\d{4}\b"),
    re.compile(r"\b(?:CPF|RG|NIT|PIS|PASEP|CNH|CTPS|Nome|Reclamante|Reclamad[oa]|Requerente|Periciad[oa]|Segurado|Endere[cç]o|Assinatura|Telefone|E-mail|Processo)\b\s*[:=]", re.I),
)


def sensitive_line(text: str) -> bool:
    return any(p.search(text) for p in PATTERNS)


def ocr_lines(path: Path, lang: str, tesseract: str):
    process = subprocess.run(
        [tesseract, str(path), "stdout", "-l", lang, "tsv"],
        capture_output=True, check=True, timeout=180,
        encoding="utf-8", errors="strict",
    )
    groups = defaultdict(list)
    for row in csv.DictReader(io.StringIO(process.stdout), delimiter="\t"):
        if row.get("level") == "5" and row.get("text", "").strip():
            groups[tuple(row[k] for k in ("block_num", "par_num", "line_num"))].append(row)
    return groups


def raster_candidate(source: Path, destination: Path, *, dpi: int = 220,
                     lang: str = "por+eng", tesseract: str = "tesseract") -> dict:
    source = source.resolve(strict=True)
    destination = destination.resolve()
    if source == destination or destination.exists():
        raise ValueError("Destination must be a new file; originals are immutable")
    if dpi < 150 or dpi > 300:
        raise ValueError("DPI must be between 150 and 300")
    page_results = []
    with fitz.open(source) as original, fitz.open() as result:
        if original.is_encrypted or not original.page_count:
            raise ValueError("Unreadable or encrypted source")
        with tempfile.TemporaryDirectory(prefix="similar-redact-") as tmp:
            for index, page in enumerate(original):
                scale = dpi / 72
                if page.rect.width * page.rect.height * scale**2 > 30_000_000:
                    raise ValueError("Page too large for bounded rendering")
                pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale),
                                      colorspace=fitz.csRGB, alpha=False, annots=True)
                image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                path = Path(tmp) / "page.png"
                image.save(path)
                # OCR the visible pixels, not only the original PDF's hidden text layer.
                groups = ocr_lines(path, lang, tesseract)
                masks = []
                for rows in groups.values():
                    line = " ".join(w["text"] for w in rows)
                    if sensitive_line(line):
                        x0 = min(int(w["left"]) for w in rows)
                        y0 = min(int(w["top"]) for w in rows)
                        x1 = max(int(w["left"]) + int(w["width"]) for w in rows)
                        y1 = max(int(w["top"]) + int(w["height"]) for w in rows)
                        masks.append((x0, y0, x1, y1))
                # Native text may help locate identifiers the visible OCR missed.
                native = defaultdict(list)
                for word in page.get_text("words"):
                    native[(word[5], word[6])].append(word)
                for words in native.values():
                    if sensitive_line(" ".join(w[4] for w in words)):
                        rect = fitz.Rect(min(w[0] for w in words), min(w[1] for w in words),
                                         max(w[2] for w in words), max(w[3] for w in words))
                        rect = rect * page.rotation_matrix * fitz.Matrix(scale, scale)
                        masks.append(tuple(rect))
                draw = ImageDraw.Draw(image)
                for x0, y0, x1, y1 in masks:
                    draw.rectangle((max(0, x0-5), max(0, y0-5),
                                    min(image.width-1, x1+5),
                                    min(image.height-1, y1+5)), fill="black")
                # Second visible-pixel read for surviving recognized identifiers.
                # Zero hits is not proof of anonymization; all pages require review.
                image.save(path)
                remaining = ocr_lines(path, lang, tesseract)
                residual = sum(sensitive_line(" ".join(w["text"] for w in rows))
                               for rows in remaining.values())
                # Reconstruct a PDF from new images only; do not clone source objects.
                # Add an unmistakable non-final label outside the original page area.
                target = result.new_page(width=page.rect.width, height=page.rect.height+24)
                data = io.BytesIO()
                image.save(data, format="PNG")
                target.insert_image(fitz.Rect(0, 24, target.rect.width, target.rect.height),
                                    stream=data.getvalue())
                target.insert_text((8, 15), "RASCUNHO PRIVADO - REVISAO OBRIGATORIA",
                                   fontsize=9, color=(0.7, 0, 0))
                page_results.append({"page": index+1, "maskCount": len(masks),
                                     "ocrWordCount": sum(len(rows) for rows in groups.values()),
                                     "residualPatternLines": residual,
                                     "status": "needs_visual_review"})
        result.set_metadata({})
        result.save(destination, garbage=4, deflate=True)
    # Check the newly constructed file has no original text layer, links or embedded files.
    with fitz.open(destination) as check:
        if check.embfile_count() or any(p.get_links() or
                p.get_text().strip() != "RASCUNHO PRIVADO - REVISAO OBRIGATORIA" for p in check):
            raise ValueError("Candidate failed structural verification; do not use")
    return {"status": "needs_visual_review", "publishable": False,
            "pageCount": len(page_results), "pages": page_results}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--dpi", type=int, default=220)
    parser.add_argument("--lang", default="por+eng")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    try:
        print(json.dumps(raster_candidate(args.source, args.destination,
                                          dpi=args.dpi, lang=args.lang, tesseract=args.tesseract)))
    except Exception:
        # OCR errors may contain names/paths; never print original content.
        print(json.dumps({"status": "failed", "publishable": False}))
        raise SystemExit(1)
