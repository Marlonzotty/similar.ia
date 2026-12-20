"""Smoke test offline do extrator com um PDF rasterizado fictício."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--languages", default="por+eng")
    parser.add_argument("--font", default="DejaVuSans.ttf")
    args = parser.parse_args()
    helper = Path(__file__).with_name("pdf_extract.py")
    lines = [
        "DOCUMENTO FICTICIO PARA TESTE",
        "Este documento simulado serve somente para validar a leitura.",
        "O texto deve continuar pesquisavel apos a conversao do arquivo.",
        "Nenhum laudo ou documento privado foi usado nesta verificacao.",
        "O resultado esperado e uma pagina com texto legivel."
    ]

    with TemporaryDirectory(prefix="similar-ocr-qa-") as directory:
        original = Path(directory, "original.pdf")
        searchable = Path(directory, "pesquisavel.pdf")
        extracted = Path(directory, "texto.jsonl")

        def inspect(path: Path) -> dict:
            data = subprocess.check_output([sys.executable, helper, "inspect", path], text=True)
            return json.loads(data)

        image = Image.new("RGB", (1600, 1100), "white")
        ImageDraw.Draw(image).multiline_text((100, 190), "\n".join(lines), font=ImageFont.truetype(args.font, 34), fill="black", spacing=28)
        image.save(original, "PDF", resolution=225.0)
        before = inspect(original)
        if before["pageCount"] != 1 or before["emptyPages"] != 1 or not before["requiresOcr"]:
            raise RuntimeError(f"PDF fictício deveria exigir OCR: {before}")
        subprocess.run([
            "ocrmypdf", "--skip-text", "-l", args.languages, "--output-type", "pdf",
            "--optimize", "0", "--jobs", "1", str(original), str(searchable)
        ], check=True)
        after = inspect(searchable)
        subprocess.run([sys.executable, helper, "extract", searchable, extracted], check=True)
        rows = [json.loads(line) for line in extracted.read_text(encoding="utf-8").splitlines()]
        if (after["pageCount"] != 1 or after["textualPages"] != 1 or after["requiresOcr"]
                or len(rows) != 1 or rows[0]["pageNumber"] != 1
                or "DOCUMENTO FICTICIO PARA TESTE" not in " ".join(rows[0]["text"].upper().split())):
            raise RuntimeError(f"PDF pesquisável não validado: {after}")
        print("OCR validado: 1 página sem texto virou 1 página pesquisável.")


if __name__ == "__main__":
    main()
