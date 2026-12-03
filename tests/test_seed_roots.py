import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import build_data as bd  # noqa: E402
import seed_roots as sr  # noqa: E402


def entriesFrom(text):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "ids.txt"
        path.write_text(text, encoding="utf-8")
        return bd.build(path, None)[0]


class SeedRoots(unittest.TestCase):
    def test_equivalents(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "eq.txt"
            path.write_text(
                "# comment\n2E85 ; 4EBB # PERSON\n2F00..2F01 ; 4E00\n", encoding="utf-8"
            )
            self.assertEqual(
                sr.readEquivalents(path), {0x2E85: 0x4EBB, 0x2F00: 0x4E00, 0x2F01: 0x4E00}
            )

    def test_radical_lines_only_list_characters_in_the_data(self):
        entries = entriesFrom("言\t⿱亠⿱二口\n⺼\t⿵冂⺀\n")
        lines = sr.radicalLines(entries, {0x2F94: 0x8A00, 0x2EBC: 0x8089})
        body = [line for line in lines if not line.startswith("#")]
        self.assertIn("言  # U+2F94 KANGXI RADICAL SPEECH = U+8A00", body)
        # the radical itself is in the data, its equivalent 肉 is not
        self.assertIn("⺼  # U+2EBC CJK RADICAL MEAT = U+8089", body)
        self.assertFalse(any(line.startswith("⼀") for line in body))

    def test_removals(self):
        entries = entriesFrom(
            "人\t#(-丿乀)\n口\t#(-丨𠃍-一z)\n从\t⿰人人\n回\t⿴囗口\n囗\t#(-丨𠃍-一z)\n"
        )
        lines = sr.removalLines(entries, keep=set())
        self.assertEqual(lines[1:], ["!从  # ⿰人人"])  # 回 is two different parts
        self.assertEqual(sr.removalLines(entries, keep={"从"})[1:], [])

    def test_real_roots_file(self):
        path = ROOT / "data-src" / "roots.txt"
        if not path.exists():
            self.skipTest("no roots.txt")
        entries, _, warnings = bd.build(ROOT / "data-src" / "ids.txt", path)
        for char in "言虫糸月目魚馬貝門田隹":
            self.assertEqual(entries[char].root, "list", char)
        for char in "从吕双亿忆艺孔乳":
            self.assertIsNone(entries[char].root, char)
        for char in "日亻心鳥亡":
            self.assertEqual(entries[char].root, "stroke-part", char)
        self.assertEqual(entries["口"].root, "strokes")  # a radical keeps its rule
        self.assertEqual(warnings, [])


if __name__ == "__main__":
    unittest.main()
