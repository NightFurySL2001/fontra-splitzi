import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import build_data as bd  # noqa: E402

IDS_TXT = ROOT / "data-src" / "ids.txt"


def entriesFrom(text, roots=""):
    with tempfile.TemporaryDirectory() as tmp:
        idsPath = Path(tmp) / "ids.txt"
        idsPath.write_text(text, encoding="utf-8")
        rootsPath = Path(tmp) / "roots.txt"
        rootsPath.write_text(roots, encoding="utf-8")
        return bd.build(idsPath, rootsPath)


class CleanAndParse(unittest.TestCase):
    def test_tags(self):
        self.assertEqual(bd.splitTags("⿰口七(.,V)"), ("⿰口七", [".", "V"]))
        self.assertEqual(bd.splitTags("⿰木木"), ("⿰木木", ["."]))
        self.assertEqual(bd.splitTags("#(H)(.)"), ("#(H)", ["."]))
        # a chain at the end is not a tag list
        self.assertEqual(bd.splitTags("#(HSHS)"), ("#(HSHS)", ["."]))
        self.assertEqual(bd.splitTags("⿱一一()"), ("⿱一一", ["."]))

    def test_labels_and_overlap_details_are_removed(self):
        seq = bd.cleanSequence("{?0丗}⿻⿺𠃊〢一(P)")
        self.assertEqual((seq.ids, seq.tags), ("⿻⿺𠃊〢一", ["P"]))
        self.assertEqual(bd.cleanSequence("⿻[1:]亅⿱⿻𠃊一八").ids, "⿻亅⿱⿻𠃊一八")
        self.assertEqual(bd.cleanSequence("⿴⿻[x_]⺆一丶(y)").ids, "⿴⿻⺆一丶")
        self.assertEqual(bd.cleanSequence("⿰口⿻[,,r]丿⿱冖⿻㇈一(V)").ids, "⿰口⿻丿⿱冖⿻㇈一")

    def test_region_label(self):
        seq = bd.cleanSequence("{𡮂T}⿱小𤽄(T)")
        self.assertEqual(seq.tags, ["T"])
        seq = bd.cleanSequence("{𡮂J}⿱小𤽄")
        self.assertEqual(seq.tags, ["J"])

    def test_component_variant_marker(self):
        self.assertEqual(bd.cleanSequence("⿱⿴𦥑与qs又").ids, "⿱⿴𦥑与又")

    def test_parse(self):
        self.assertEqual(bd.parse("⿰木目"), ("⿰", ["木", "目"]))
        self.assertEqual(bd.parse("⿲丶⿺乚丶丶"), ("⿲", ["丶", ("⿺", ["乚", "丶"]), "丶"]))
        self.assertEqual(bd.parse("#(-丨𠃍-一z)"), ("#", "(-丨𠃍-一z)"))
        self.assertEqual(bd.parse("⿻亅⿱#(丿𠃊)八"), ("⿻", ["亅", ("⿱", [("#", "(丿𠃊)"), "八"])]))
        self.assertEqual(bd.parse("⿼ユ十"), ("⿼", ["ユ", "十"]))
        self.assertEqual(bd.parse("⿾子"), ("⿾", ["子"]))
        # supplementary-plane components are one character
        self.assertEqual(bd.parse("⿰口𠤎"), ("⿰", ["口", "𠤎"]))

    def test_parse_errors(self):
        for bad in ["⿰木", "⿰木目心", ""]:
            with self.assertRaises(bd.IDSError):
                bd.parse(bad)
        with self.assertRaises(bd.IDSError):
            bd.cleanSequence("⿰止?")

    def test_chain_stroke_count(self):
        self.assertEqual(bd.chainStrokeCount("(H)"), 1)
        self.assertEqual(bd.chainStrokeCount("(SHwg)"), 1)  # 乚, one stroke
        self.assertEqual(bd.chainStrokeCount("(HSHS)"), 1)  # ㇎, one stroke
        self.assertEqual(bd.chainStrokeCount("(-丿乀)"), 2)  # 人
        self.assertEqual(bd.chainStrokeCount("(-丨𠃍-一z)"), 3)  # 口


class Roots(unittest.TestCase):
    SAMPLE = "\n".join(
        [
            "一\t#(H)(.);{一}#(T)(t)",
            "丨\t#(S)",
            "丿\t#(P)",
            "丶\t#(D)",
            "口\t#(-丨𠃍-一z)",
            "人\t#(-丿乀)",
            "十\t⿻丨一",
            "木\t⿻十人",
            "囗\t{囗}#(-丨𠃍-一z)",
            "日\t⿴囗一",
            "亻\t⿱丿丨",
            "目\t⿴囗三",
            "三\t⿱一二",
            "二\t⿱一一",
            "相\t⿰木目",
            "心\t⿲丶⿺乚丶丶",
            "乚\t#(SHwg)",
            "想\t⿱相心",
            "林\t⿰木木",
            "甲\t⿰乙丙",
            "乙\t⿰甲丙",
            "丙\t⿱一内",
            "内\t⿵冂人",
            "冂\t#(-丨𠃌)",
        ]
    )

    def roots(self, roots=""):
        entries, errors, warnings = entriesFrom(self.SAMPLE, roots)
        self.assertEqual(errors, [])
        return {c: e.root for c, e in entries.items()}, warnings

    def test_rules(self):
        roots, _ = self.roots()
        self.assertEqual(roots["一"], "strokes")
        self.assertEqual(roots["口"], "strokes")
        self.assertEqual(roots["人"], "strokes")
        self.assertEqual(roots["木"], "overlap")
        self.assertEqual(roots["十"], "overlap")
        self.assertEqual(roots["日"], "stroke-part")  # 囗 + 一
        self.assertEqual(roots["亻"], "stroke-part")
        self.assertEqual(roots["心"], "stroke-part")
        self.assertEqual(roots["二"], "stroke-part")
        self.assertIsNone(roots["相"])
        self.assertIsNone(roots["想"])
        self.assertIsNone(roots["林"])
        self.assertEqual(roots["内"], "stroke-pair")  # 冂 + 人, both chains
        self.assertIsNone(roots["相"])  # 木 is ⿻, not a chain

    def test_stroke_pair(self):
        entries, errors, _ = entriesFrom(
            "人\t#(-丿乀)\n口\t#(-丨𠃍-一z)\n从\t⿰人人\n吕\t⿱口口\n"
            "卬\t⿰#(丿𠃊)卩\n卩\t#(𠃌丨)\n品\t⿱口吅\n吅\t⿰口口\n喿\t⿳口口口"
        )
        self.assertEqual(errors, [])
        self.assertEqual(entries["从"].root, "stroke-pair")
        self.assertEqual(entries["吕"].root, "stroke-pair")
        self.assertEqual(entries["卬"].root, "stroke-pair")  # #(…) written in place
        self.assertIsNone(entries["品"].root)  # 吅 is not a chain itself
        self.assertIsNone(entries["喿"].root)  # three parts

    def test_loops_become_roots(self):
        roots, _ = self.roots()
        self.assertEqual(roots["甲"], "loop")
        self.assertEqual(roots["乙"], "loop")
        self.assertEqual(roots["丙"], "stroke-part")

    def test_roots_list(self):
        roots, warnings = self.roots("相\n!日\n!口\n# comment\n")
        self.assertEqual(roots["相"], "list")
        self.assertIsNone(roots["日"])
        self.assertEqual(roots["口"], "strokes")  # can't be broken down
        self.assertTrue(any("!口" in w for w in warnings))

    def test_listed_stroke_is_a_component(self):
        sample = "丿\t#(P)\n丨\t#(S)\n亻\t⿱丿丨\n乙\t#(HPHwg)\n亿\t⿰亻乙\n一\t#(H)\n二\t⿱一一\n"
        entries, _, _ = entriesFrom(sample)
        self.assertEqual(entries["亿"].root, "stroke-part")  # 乙 is one stroke
        # listed as a root (a radical), 乙 is a component: 亿 is split
        entries, _, _ = entriesFrom(sample, "乙\n一\n丿\n")
        self.assertIsNone(entries["亿"].root)
        # a listed basic stroke still counts as a stroke
        self.assertEqual(entries["亻"].root, "stroke-part")
        self.assertEqual(entries["二"].root, "stroke-part")

    def test_unlisted_part(self):
        entries, _, _ = entriesFrom("好\t⿰女子")
        self.assertEqual(entries["女"].root, "unlisted")
        self.assertIsNone(entries["好"].root)

    def test_leaves(self):
        entries, _, _ = entriesFrom(self.SAMPLE)
        leaves = bd.rootLeaves(entries)
        # 目 = 囗 + 三 is not a root (囗 is three strokes, 三 a root)
        self.assertEqual(leaves["相"], {"木", "囗", "三"})
        self.assertEqual(leaves["想"], {"木", "囗", "三", "心"})
        self.assertEqual(leaves["林"], {"木"})
        self.assertEqual(leaves["口"], {"口"})

    def test_json_form(self):
        entries, _, _ = entriesFrom("叱\t⿰口𠤎(.);{?叱}⿰口七(V)\n口\t#(-丨𠃍-一z)")
        data = bd.toJSON(entries)
        self.assertEqual(data["chars"]["叱"], {"ids": ["⿰口𠤎", ["⿰口七", "V"]]})
        # roots carry no sequences
        self.assertEqual(data["chars"]["口"], {"root": True})
        self.assertEqual(data["chars"]["七"], {"root": True})
        self.assertEqual(entries["七"].root, "unlisted")  # the reason stays in Python

    def test_only_region_sequences_are_kept(self):
        entries, _, _ = entriesFrom(
            "丹\t⿴⿻⺆一丶(.);⿴⿻[x_]⺆一丶(y);⿴⿻⺆一丨(.s);⿴⿻冂一丶(pd)\n"
            "鷹\t⿸䧹鳥(.,J,qs)\n"
            "叱\t⿰口𠤎(.);{?叱}⿰口七(V);⿰口七(y);⿰口匕(P)\n"
            "晋\t⿱亚日(q3883,);⿱亜日(y)\n"
        )
        chars = bd.toJSON(entries)["chars"]
        self.assertEqual(chars["丹"]["ids"], ["⿴⿻⺆一丶"])
        self.assertEqual(chars["鷹"]["ids"], [["⿸䧹鳥", ".,J"]])
        self.assertEqual(chars["叱"]["ids"], ["⿰口𠤎", ["⿰口七", "V"]])
        # no sequence for a kept region: the first one is kept, for all regions
        self.assertEqual(chars["晋"]["ids"], ["⿱亚日"])


class Blocks(unittest.TestCase):
    def test_parse_blocks(self):
        self.assertEqual(bd.parseBlocks("all"), [])
        self.assertEqual(bd.parseBlocks(""), [])
        self.assertEqual(
            bd.parseBlocks("basic, Ext-A"), [(0x4E00, 0x9FFF), (0x3400, 0x4DBF)]
        )
        with self.assertRaises(ValueError):
            bd.parseBlocks("basic,ext-z")

    def test_select_keeps_parts_outside_the_blocks(self):
        entries, _, _ = entriesFrom(
            "丿\t#(P)\n一\t#(H)\n"
            "𠂉\t⿰丿一\n"  # Ext-B, a root (stroke-part)
            "𠀀\t⿰𠂉𠂉\n"  # Ext-B, not used by anything in Basic
            "𢀖\t⿱一𠂉\n"  # Ext-B, not used by anything in Basic
            "仁\t⿰亻二\n亻\t⿱丿丨\n二\t⿱一一\n丨\t#(S)\n"
            "𤰞\t⿱𠂉二\n"  # Ext-B part of 卑 that is broken down further
            "卑\t⿱丿𤰞\n"
            "鬯\t⿱𤰞⿰匕丶\n匕\t#(PSH)\n丶\t#(D)\n"
        )
        chars = bd.selectChars(entries, bd.parseBlocks("basic"))
        # every Basic character
        self.assertTrue({"仁", "卑", "鬯", "丿", "一"} <= chars)
        # parts outside Basic that a Basic character's breakdown uses
        self.assertIn("𤰞", chars)  # 鬯 = 𤰞 + …; 𤰞 is broken down
        self.assertIn("𠂉", chars)  # …into 𠂉 + 二
        self.assertNotIn("𠀀", chars)
        self.assertNotIn("𢀖", chars)
        json = bd.toJSON(entries, chars)["chars"]
        self.assertNotIn("𠀀", json)
        self.assertIn("𤰞", json)


@unittest.skipUnless(IDS_TXT.exists(), "data-src/ids.txt missing")
class RealData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries, cls.errors, cls.warnings = bd.build(IDS_TXT, None)

    def root(self, char):
        return self.entries[char].root

    def test_everything_parses(self):
        self.assertEqual(self.errors, [])

    def test_examples(self):
        expected = {
            "一": "strokes",
            "口": "strokes",
            "人": "strokes",
            "木": "overlap",
            "十": "overlap",
            "大": "overlap",
            "子": "overlap",
            "日": "stroke-part",
            "鳥": "stroke-part",
            "亻": "stroke-part",
            "广": "stroke-part",
            "心": "stroke-part",
        }
        for char, reason in expected.items():
            self.assertEqual(self.root(char), reason, char)
        for char in "相想林鷹隹":
            self.assertIsNone(self.root(char), char)

    def test_breakdown_terminates_and_ends_in_roots(self):
        leaves = bd.rootLeaves(self.entries)
        for char, found in leaves.items():
            for leaf in found:
                self.assertIsNotNone(self.entries[leaf].root, (char, leaf))
        self.assertEqual(leaves["林"], {"木"})
        self.assertTrue({"木", "心"} <= leaves["想"])

    def test_json_round_trip(self):
        data = json.loads(json.dumps(bd.toJSON(self.entries), ensure_ascii=False))
        self.assertIs(data["chars"]["口"]["root"], True)
        self.assertNotIn("root", data["chars"]["相"])


if __name__ == "__main__":
    unittest.main()
