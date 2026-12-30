"""Local, page-scoped extraction. Never send the document to a remote model."""
from __future__ import annotations

import argparse
import json
import os
import re
import tempfile
import subprocess
from pathlib import Path

from pdf_extract import open_reader, page_metrics


# Recover explicitly labelled codes from the linear reading as well as structure.
# Never infer a code from other rows, a profession, a filename or an incomplete digit.
CODE_LINE = re.compile(r"^[ \t]*(?:CBO(?:[ \t]*\(2002\))?|CNAE(?:[ \t]+principal)?)[ \t]*[:=][ \t]*(?:\d{4}[ .-]?\d{2}|\d{2}[ .]?\d{2}[- ]?\d[/ -]?\d{2})[ \t]*$", re.IGNORECASE | re.MULTILINE)


def explicit_code_lines(text: str) -> list[str]:
    # A code on its own line with the label; do not join unrelated cells.
    return list(dict.fromkeys(match.group(0).strip() for match in CODE_LINE.finditer(text)))


def read_cli_text(args: list[str], timeout: int) -> str:
    """Tesseract emits UTF-8, including on Windows with a legacy code page."""
    return subprocess.run(args, capture_output=True, encoding="utf-8", errors="strict",
                          check=True, timeout=timeout).stdout or ""


def linear_ocr(pdf: Path, page_no: int) -> str:
    import pypdfium2 as pdfium
    # Independent line-preserving read for scanned pages where layout separates labels and values.
    with tempfile.TemporaryDirectory(prefix="similar-linear-") as work:
        image = Path(work) / "page.png"
        document = pdfium.PdfDocument(str(pdf))
        page = document[page_no - 1]
        try:
            width, height = page.get_size()
            scale = min(4.0, (25_000_000 / max(width * height, 1)) ** 0.5)
            bitmap = page.render(scale=scale)
            try:
                bitmap.to_pil().save(image)
            finally:
                bitmap.close()
        finally:
            page.close()
            document.close()
        return read_cli_text(["tesseract", str(image), "stdout", "-l", "por+eng", "--psm", "6"], 180)


def extract(pdf: Path, output: Path, artifacts: Path, max_pages: int) -> None:
    from docling.datamodel.base_models import InputFormat, ConversionStatus
    from docling.datamodel.pipeline_options import PdfPipelineOptions, TesseractCliOcrOptions
    from docling.datamodel.accelerator_options import AcceleratorOptions, AcceleratorDevice
    from docling.document_converter import DocumentConverter, PdfFormatOption

    if not artifacts.is_dir():
        raise RuntimeError("Local model artifacts are required")
    langs = read_cli_text(["tesseract", "--list-langs"], 30).splitlines()
    if not {"por", "eng"}.issubset({line.strip() for line in langs}):
        raise RuntimeError("Tesseract requires por and eng")
    reader = open_reader(pdf)
    count = len(reader.pages)
    if count < 1 or count > max_pages:
        raise RuntimeError("PDF page count outside worker limits")
    # Full-page OCR even if the old text layer exists but is corrupt. Keep PDF unchanged.
    options = PdfPipelineOptions(
        artifacts_path=artifacts, enable_remote_services=False, allow_external_plugins=False,
        do_ocr=True, do_table_structure=True,
        ocr_options=TesseractCliOcrOptions(lang=["por", "eng"], mode="full_page"),
        accelerator_options=AcceleratorOptions(num_threads=2, device=AcceleratorDevice.CPU),
    )
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    with output.open("x", encoding="utf-8", newline="\n") as target:
        for page in range(1, count + 1):
            result = converter.convert(pdf, page_range=(page, page), raises_on_error=True)
            if result.status != ConversionStatus.SUCCESS or set(result.document.pages) != {page}:
                raise RuntimeError("Docling did not return the expected complete page")
            text = result.document.export_to_markdown(page_no=page, image_placeholder="", include_annotations=False).replace("\x00", "").strip()
            native_text = (reader.pages[page - 1].extract_text() or "").replace("\x00", "")
            linear_text = native_text
            if page_metrics(native_text)["qualityStatus"] != "textual":
                try:
                    linear_text = linear_ocr(pdf, page)
                except (subprocess.SubprocessError, OSError, UnicodeError):
                    # Docling remains primary; a failed supplementary pass is not a reason to fake data.
                    linear_text = ""
            # Preserve native evidence and supplement only explicit, complete code lines.
            # If the two readings conflict the application parser intentionally reports a conflict.
            extra = [line for line in explicit_code_lines(linear_text) if line not in text]
            if extra:
                text += "\n\n" + "\n".join(extra)
            target.write(json.dumps({"pageNumber": page, "text": text, **page_metrics(text)}, ensure_ascii=False) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--max-pages", type=int, default=500)
    args = parser.parse_args()
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    extract(args.pdf, args.output, args.artifacts, args.max_pages)


if __name__ == "__main__":
    main()
