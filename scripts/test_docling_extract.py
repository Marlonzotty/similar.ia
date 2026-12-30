"""Regression: Tesseract stdout is UTF-8 regardless of OS locale."""
import sys
import unittest
from docling_extract import explicit_code_lines, read_cli_text

class CliEncodingTest(unittest.TestCase):
    def test_utf8_bytes_and_evidence(self):
        # U+014D encodes as C5 8D, which an OS cp1252 decoder rejects.
        expected = "\u014d Fict\u00edcio\nCBO: 1234-56\n"
        actual = read_cli_text([sys.executable, "-c", f"import sys;sys.stdout.buffer.write({expected.encode('utf-8')!r})"], 10)
        self.assertEqual(actual, expected)
        self.assertEqual(explicit_code_lines(actual), ["CBO: 1234-56"])

if __name__ == "__main__":
    unittest.main()
