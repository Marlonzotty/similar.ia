"""Synthetic fixture only. No production files or network."""
import io
import tempfile
import unittest
from pathlib import Path

import pymupdf as fitz
from PIL import Image
from editorial_redaction_candidate import raster_candidate, sensitive_line


class CandidateTest(unittest.TestCase):
    def test_patterns(self):
        self.assertTrue(sensitive_line("CPF: 123.456.789-00"))
        self.assertTrue(sensitive_line("Nome: Pessoa Ficticia"))
        self.assertTrue(sensitive_line("cliente@example.invalid"))
        self.assertFalse(sensitive_line("CBO: 7244-15; ruido de 85 dB(A)"))

    def test_digital_and_scanned_private(self):
        with tempfile.TemporaryDirectory() as tmp:
            original, candidate = Path(tmp)/"source.pdf", Path(tmp)/"draft.pdf"
            with fitz.open() as doc:
                digital = doc.new_page(width=450, height=300)
                digital.insert_text((35, 45), "CPF: 123.456.789-00", fontsize=18)
                digital.insert_text((35, 110), "Technical measurement 85 dB", fontsize=18)
                digital.insert_text((35, 160), "hidden test data", render_mode=3)
                image = digital.get_pixmap(matrix=fitz.Matrix(3, 3))
                scanned = doc.new_page(width=450, height=300)
                scanned.insert_image(scanned.rect, stream=image.tobytes("png"))
                doc.embfile_add("private.txt", b"synthetic hidden data")
                doc.set_metadata({"author":"synthetic personal name"})
                doc.save(original)
            before = original.read_bytes()
            result = raster_candidate(original, candidate, dpi=180, lang="eng")
            self.assertFalse(result["publishable"])
            self.assertEqual(result["pageCount"], 2)
            self.assertTrue(all(p["maskCount"] for p in result["pages"]))
            self.assertTrue(all(p["residualPatternLines"] == 0 for p in result["pages"]))
            with fitz.open(candidate) as doc:
                self.assertEqual(doc.embfile_count(), 0)
                self.assertFalse(doc.metadata.get("author"))
                for page in doc:
                    self.assertNotIn("123.456", page.get_text())
                    self.assertIn("RASCUNHO PRIVADO",page.get_text())
                    pix=page.get_pixmap(matrix=fitz.Matrix(2,2))
                    image=Image.open(io.BytesIO(pix.tobytes("png")))
                    # Visible masks over the first line, and preserved lower technical material.
                    self.assertEqual(image.getpixel((100, 2*(24+40)))[:3], (0,0,0))
            self.assertEqual(original.read_bytes(),before)
            with self.assertRaises(ValueError):
                raster_candidate(original, original)
            with self.assertRaises(ValueError):
                raster_candidate(original, candidate)


if __name__ == "__main__":
    unittest.main()
