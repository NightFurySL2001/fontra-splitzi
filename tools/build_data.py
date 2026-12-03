"""Build splitzi's character data from yi-bai/ids (``data-src/ids.txt``).

Usage::

    python tools/build_data.py [--ids data-src/ids.txt] [--roots data-src/roots.txt]
                               [--out src/fontra_splitzi/plugin/data/ids.json]
                               [--report data-src/roots-report.tsv]
                               [--blocks basic,ext-a]

Input format (one character per line, tab separated)::

    char <TAB> IDS(tags);IDS(tags);... [<TAB> alternate IDS;...]

Each IDS is cleaned (``{…}`` labels and ``[…]`` overlap details removed, see
https://nightfurysl2001.github.io/bai-ids) and parsed. Only sequences tagged
for ``.`` or a region in ``G H T J K V U`` are kept (their other tags are
dropped); lowercase stroke variants and other sources are left out. A
character with no primary sequence for those keeps its first one, as '.'
(晋 is only listed as a UCV variant). Then every
character is
checked against the root rules, applied to its *default* sequence (the first
primary sequence tagged ``.``, else the first primary sequence):

``list``         listed in roots.txt (``!X`` there means "never a root")
``strokes``      the sequence is a stroke chain ``#(…)``: 一 口 人
``overlap``      the top structure is ⿻: 木 十 大 子
``stroke-part``  one of the top-level parts is a single stroke: 日 鳥 亻 广 心.
                 A stroke listed in roots.txt (乙 乚 亅 乛) doesn't count, unless
                 it is a basic stroke (一 丨 丿 丶): 亿 = 亻 + 乙 is split
``stroke-pair``  exactly two parts, both stroke chains: written as #(…), or a
                 character described as one (口 人 又): 从 吕 回 双
``loop``         the character's decomposition leads back to itself: 鬼
``unlisted``     used as a part but has no entry of its own

A root is never broken down further when splitting characters into
components.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

IDC_ARITY = {c: 2 for c in "⿰⿱⿴⿵⿶⿷⿸⿹⿺⿻⿼⿽㇯"}  # ㇯ subtraction
IDC_ARITY.update({"⿲": 3, "⿳": 3, "⿾": 1, "⿿": 1})

# CJK Strokes block, minus ㇯ (U+31EF), which is an IDC
STROKE_BLOCK = {chr(cp) for cp in range(0x31C0, 0x31EF)}

# Region tags kept: '.' (all regions) and these sources. Sequences only for
# other tags (lowercase stroke variants, q-numbers, P/Q/M/S/B…) are dropped.
REGION_TAGS = (".", "G", "H", "T", "J", "K", "V", "U")

ROOT_REASONS = (
    "list",
    "strokes",
    "overlap",
    "stroke-part",
    "stroke-pair",
    "loop",
    "unlisted",
)

_TAGS = re.compile(r"^(.*?)\(([A-Za-z0-9.,]*)\)$", re.DOTALL)
_LETTER_RUN = re.compile(r"[A-Z][A-Za-z]*")
# a basic stroke chain: one plain stroke letter, 一 #(H), 丨 #(S), 丿 #(P), 丶 #(D)
_BASIC_STROKE = re.compile(r"^\(-?[HSPNDT]\)$")


class IDSError(ValueError):
    pass


# --- sequences -----------------------------------------------------------------


@dataclass
class Sequence:
    ids: str  # cleaned: IDCs, component characters and #(…) chains only
    tags: list[str] = field(default_factory=lambda: ["."])
    tree: object = None  # see parse()

    def encode(self):
        """JSON form: the IDS string, or [ids, "tag,tag"] when not just '.'."""
        if self.tags == ["."]:
            return self.ids
        return [self.ids, ",".join(self.tags)]


def splitTags(text: str) -> tuple[str, list[str]]:
    """'⿰口七(.,V)' -> ('⿰口七', ['.', 'V']). No tags means '.'."""
    m = _TAGS.match(text)
    if m and not m.group(1).endswith("#"):  # '#(HSHS)' is a chain, not tags
        tags = [t for t in m.group(2).split(",") if t]
        return m.group(1), tags or ["."]
    return text, ["."]


def cleanSequence(text: str) -> Sequence:
    """Remove {…} labels and […] overlap details; a label like {𡮂T} (a
    character followed by a region letter) adds that region to the tags."""
    body, tags = splitTags(text.strip())
    out = []
    i = 0
    while i < len(body):
        c = body[i]
        if c == "#" and body[i + 1 : i + 2] == "(":
            end = body.find(")", i)
            if end == -1:
                raise IDSError(f"unclosed stroke chain in {text!r}")
            out.append(body[i : end + 1])
            i = end + 1
        elif c == "{":
            end = body.find("}", i)
            if end == -1:
                raise IDSError(f"unclosed label in {text!r}")
            label = body[i + 1 : end]
            if len(label) >= 2 and "A" <= label[-1] <= "Z" and ord(label[-2]) > 127:
                if label[-1] not in tags:
                    tags = [t for t in tags if t != "."] + [label[-1]]
            i = end + 1
        elif c == "[":
            end = body.find("]", i)
            if end == -1:
                raise IDSError(f"unclosed overlap detail in {text!r}")
            i = end + 1
        elif out and re.match(r"[a-z0-9]", c) and ord(out[-1][-1]) > 127:
            # a variant marker right after a component, as in '与qs': the
            # component in its 'qs' form. It is still that component.
            while i < len(body) and re.match(r"[a-z0-9]", body[i]):
                i += 1
        elif ord(c) < 128:
            raise IDSError(f"unexpected {c!r} in {text!r}")
        else:
            out.append(c)
            i += 1
    seq = Sequence("".join(out), tags)
    seq.tree = parse(seq.ids)
    return seq


# --- parsing -------------------------------------------------------------------
#
# A tree is one of:
#   str of length 1         a component character
#   ("#", "(…)")            a stroke chain (a shape with no character)
#   (idc, [child, ...])     a structure


def tokenize(ids: str) -> list:
    tokens = []
    i = 0
    while i < len(ids):
        if ids[i] == "#":
            end = ids.index(")", i)
            tokens.append(("#", ids[i + 1 : end + 1]))
            i = end + 1
        else:
            tokens.append(ids[i])
            i += 1
    return tokens


def parse(ids: str):
    tokens = tokenize(ids)
    if not tokens:
        raise IDSError("empty sequence")
    pos = 0

    def node():
        nonlocal pos
        if pos >= len(tokens):
            raise IDSError(f"structure is missing parts in {ids!r}")
        token = tokens[pos]
        pos += 1
        if isinstance(token, str) and token in IDC_ARITY:
            return (token, [node() for _ in range(IDC_ARITY[token])])
        return token

    tree = node()
    if pos != len(tokens):
        raise IDSError(f"extra parts after the structure in {ids!r}")
    return tree


def isChain(tree) -> bool:
    return isinstance(tree, tuple) and tree[0] == "#"


def isStructure(tree) -> bool:
    return isinstance(tree, tuple) and tree[0] != "#"


def chainStrokeCount(chain: str) -> int:
    """Strokes in a chain like '(-丨𠃍-一z)': each stroke character counts
    one, and each run of stroke letters ('SHwg' = 竖弯钩) counts one."""
    inner = chain[1:-1]
    cjk = sum(1 for c in inner if ord(c) > 127)
    letters = len(_LETTER_RUN.findall(inner))
    return cjk + letters


def componentChars(tree):
    """The component characters of a tree, in order (chains skipped)."""
    if isinstance(tree, str):
        yield tree
    elif isStructure(tree):
        for child in tree[1]:
            yield from componentChars(child)


# --- the data set --------------------------------------------------------------


@dataclass
class Entry:
    char: str
    primary: list[Sequence]
    alternates: list[Sequence]
    root: str | None = None

    @property
    def default(self) -> Sequence | None:
        for seq in self.primary:
            if "." in seq.tags:
                return seq
        return self.primary[0] if self.primary else None


def readIDS(path: Path, errors: list[str]) -> dict[str, Entry]:
    entries: dict[str, Entry] = {}
    for lineNumber, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.startswith(";"):
            continue
        columns = line.split("\t")
        char = columns[0]
        lists: list[list[Sequence]] = []
        for column in (columns[1:2], columns[2:3]):
            seqs = []
            for text in (column[0].split(";") if column else []):
                if not text.strip():
                    continue
                try:
                    seq = cleanSequence(text)
                except IDSError as e:
                    errors.append(f"line {lineNumber} ({char}): {e}")
                    continue
                seqs.append(seq)
            kept = []
            for seq in seqs:
                tags = [t for t in seq.tags if t in REGION_TAGS]
                if tags:
                    seq.tags = tags
                    kept.append(seq)
            if not kept and seqs and not lists:
                # no primary sequence for a kept region (晋 is only '(q3883,)'):
                # keep the first one, for all regions, rather than lose the
                # character's structure
                seqs[0].tags = ["."]
                kept = seqs[:1]
            lists.append(kept)
        entries[char] = Entry(char, lists[0], lists[1])
    return entries


def readRootsList(path: Path | None) -> tuple[set[str], set[str]]:
    """roots.txt: characters, one or more per line (spaces ignored); a line
    starting with '!' lists characters that are never roots; '#' comments."""
    force, never = set(), set()
    if path is None or not path.exists():
        return force, never
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if not line:
            continue
        if line.startswith("!"):
            never.update(c for c in line[1:] if not c.isspace())
        else:
            force.update(c for c in line if not c.isspace())
    return force, never


def basicStrokeChars(entries: dict[str, Entry]) -> set[str]:
    """Characters that are one plain stroke: 一 丨 丿 丶 乀 ㇀."""
    return {
        char
        for char, entry in entries.items()
        if entry.default is not None
        and isChain(entry.default.tree)
        and _BASIC_STROKE.match(entry.default.tree[1])
    }


def singleStrokeChars(entries: dict[str, Entry]) -> set[str]:
    result = set(STROKE_BLOCK)
    for char, entry in entries.items():
        seq = entry.default
        if seq is not None and isChain(seq.tree) and chainStrokeCount(seq.tree[1]) == 1:
            result.add(char)
    return result


def chainChars(entries: dict[str, Entry]) -> set[str]:
    """Characters whose default sequence is a stroke chain: 一 口 人 又."""
    return {
        char
        for char, entry in entries.items()
        if entry.default is not None and isChain(entry.default.tree)
    }


def isSingleStroke(tree, strokes: set[str]) -> bool:
    if isinstance(tree, str):
        return tree in strokes
    return isChain(tree) and chainStrokeCount(tree[1]) == 1


def isStrokeChain(tree, chains: set[str]) -> bool:
    """A stroke chain #(…), written in place or as a character described as
    one."""
    return isChain(tree) or (isinstance(tree, str) and tree in chains)


def ruleRoot(entry: Entry, strokes: set[str], chains: set[str] = frozenset()) -> str | None:
    """The first rule that makes this character a root (not 'list'/'loop')."""
    seq = entry.default
    if seq is None:
        return "unlisted"
    tree = seq.tree
    if isChain(tree):
        return "strokes"
    if isinstance(tree, str):
        # described as another single character: treat like a stroke chain
        # if that is a stroke, else it is simply that component
        return "strokes" if tree in strokes or tree == entry.char else None
    if tree[0] == "⿻":
        return "overlap"
    if any(isSingleStroke(child, strokes) for child in tree[1]):
        return "stroke-part"
    children = tree[1]
    if len(children) == 2 and all(isStrokeChain(child, chains) for child in children):
        return "stroke-pair"
    return None


def findCycles(graph: dict[str, list[str]]) -> set[str]:
    """Characters on a cycle (Tarjan's algorithm, iterative)."""
    index: dict[str, int] = {}
    low: dict[str, int] = {}
    onStack: set[str] = set()
    stack: list[str] = []
    result: set[str] = set()
    counter = 0
    for start in graph:
        if start in index:
            continue
        work = [(start, iter(graph.get(start, ())))]
        index[start] = low[start] = counter
        counter += 1
        stack.append(start)
        onStack.add(start)
        while work:
            node, children = work[-1]
            advanced = False
            for child in children:
                if child not in graph:
                    continue
                if child not in index:
                    index[child] = low[child] = counter
                    counter += 1
                    stack.append(child)
                    onStack.add(child)
                    work.append((child, iter(graph.get(child, ()))))
                    advanced = True
                    break
                if child in onStack:
                    low[node] = min(low[node], index[child])
            if advanced:
                continue
            work.pop()
            if work:
                parent = work[-1][0]
                low[parent] = min(low[parent], low[node])
            if low[node] == index[node]:
                component = []
                while True:
                    member = stack.pop()
                    onStack.discard(member)
                    component.append(member)
                    if member == node:
                        break
                if len(component) > 1 or node in graph.get(node, ()):
                    result.update(component)
    return result


def markRoots(entries: dict[str, Entry], force: set[str], never: set[str]) -> list[str]:
    """Set entry.root for every character; add 'unlisted' entries for parts
    with no entry. Returns warnings."""
    warnings = []
    for char in sorted(force | never):
        if char not in entries:
            warnings.append(f"roots.txt: {char} has no entry in the IDS data")

    # parts with no entry of their own
    for entry in list(entries.values()):
        for seq in entry.primary + entry.alternates:
            for part in componentChars(seq.tree):
                if part not in entries:
                    entries[part] = Entry(part, [], [])

    # Single strokes that make their character a 'stroke-part' root. A listed
    # root (a radical such as 乙 乚 亅 乛) is a real component, not just a
    # stroke, unless it is a basic stroke (一 丨 丿 丶): 亿 = 亻 + 乙 is split,
    # 日 = 囗 + 一 is not.
    strokes = singleStrokeChars(entries) - (force - basicStrokeChars(entries))
    chains = chainChars(entries)
    for char, entry in entries.items():
        reason = ruleRoot(entry, strokes, chains)
        if char in force:
            # keep the rule's reason when a rule already makes it a root, so
            # 'list' counts only the roots the list adds
            entry.root = reason or "list"
            continue
        if char in never:
            if reason in ("strokes", "unlisted"):
                warnings.append(f"roots.txt: !{char} ignored, it has no parts ({reason})")
            else:
                reason = None
        entry.root = reason

    # loops among the characters that would still be broken down
    open_ = {char for char, entry in entries.items() if entry.root is None}
    graph = {
        char: [p for p in componentChars(entries[char].default.tree) if p in open_]
        for char in open_
    }
    for char in findCycles(graph):
        if char in never:
            warnings.append(f"roots.txt: !{char} is on a loop; marked as a root anyway")
        entries[char].root = "loop"
    return warnings


def rootLeaves(entries: dict[str, Entry]) -> dict[str, frozenset[str]]:
    """For every character, the roots it breaks down into (itself if a root)."""
    memo: dict[str, frozenset[str]] = {}

    def leaves(char: str) -> frozenset[str]:
        if char in memo:
            return memo[char]
        entry = entries[char]
        if entry.root is not None:
            result = frozenset([char])
        else:
            memo[char] = frozenset()  # cycle guard (markRoots removes cycles)
            result = frozenset().union(
                *(leaves(p) for p in componentChars(entry.default.tree))
            )
        memo[char] = result
        return result

    sys.setrecursionlimit(max(sys.getrecursionlimit(), 10000))
    for char in entries:
        leaves(char)
    return memo


# --- block selection ----------------------------------------------------------

# CJK Unified Ideographs blocks, for --blocks
BLOCKS = {
    "basic": (0x4E00, 0x9FFF),
    "ext-a": (0x3400, 0x4DBF),
    "ext-b": (0x20000, 0x2A6DF),
    "ext-c": (0x2A700, 0x2B73F),
    "ext-d": (0x2B740, 0x2B81F),
    "ext-e": (0x2B820, 0x2CEAF),
    "ext-f": (0x2CEB0, 0x2EBEF),
    "ext-i": (0x2EBF0, 0x2EE5F),
    "ext-g": (0x30000, 0x3134F),
    "ext-h": (0x31350, 0x323AF),
    "ext-j": (0x323B0, 0x3347F),
}


def parseBlocks(text: str) -> list[tuple[int, int]]:
    """'basic,ext-a' -> their code point ranges; 'all' -> []: no filter."""
    names = [name.strip().lower() for name in text.split(",") if name.strip()]
    if not names or names == ["all"]:
        return []
    unknown = [name for name in names if name not in BLOCKS]
    if unknown:
        raise ValueError(
            f"unknown block(s) {', '.join(unknown)}; choose from all, {', '.join(BLOCKS)}"
        )
    return [BLOCKS[name] for name in names]


def inBlocks(char: str, ranges: list[tuple[int, int]]) -> bool:
    return any(start <= ord(char) <= end for start, end in ranges)


def selectChars(entries: dict[str, Entry], ranges: list[tuple[int, int]]) -> set[str]:
    """The characters in the blocks, plus every character their breakdown
    uses (in any kept sequence, through all levels), wherever it is: 鷹 needs
    䧹 and 鳥, and parts like 𠂉 (Ext-B) or ⺈ (a radical) are kept too."""
    if not ranges:
        return set(entries)
    selected = {char for char in entries if inBlocks(char, ranges)}
    todo = list(selected)
    while todo:
        entry = entries[todo.pop()]
        if entry.root is not None:
            continue  # a root is never broken down: its parts aren't needed
        for seq in entry.primary + entry.alternates:
            for part in componentChars(seq.tree):
                if part not in selected:
                    selected.add(part)
                    todo.append(part)
    return selected


# --- output --------------------------------------------------------------------


def toJSON(entries: dict[str, Entry], chars_: set[str] | None = None) -> dict:
    chars = {}
    for char, entry in entries.items():
        if chars_ is not None and char not in chars_:
            continue
        if entry.root:
            # a root is never broken down: its sequences aren't needed (the
            # rule that made it a root is in the report)
            chars[char] = {"root": True}
            continue
        item: dict = {"ids": [seq.encode() for seq in entry.primary]}
        if entry.alternates:
            item["alt"] = [seq.encode() for seq in entry.alternates]
        chars[char] = item
    return {
        "format": 1,
        "source": "yi-bai/ids, MIT License, Copyright (c) 2021 Yi Bai "
        "(https://github.com/yi-bai/ids); see LICENSE-ids.txt",
        "notes": {
            "ids": "primary sequences; a string, or [sequence, 'tag,tag'] when "
            "not tagged '.' only. The default sequence is the first tagged "
            "'.', else the first.",
            "alt": "alternate sequences, same form",
            "root": "true when the character is a root (never broken down); "
            "roots have no ids/alt",
            "tags": "only sequences for these region tags are kept: "
            + " ".join(REGION_TAGS),
        },
        "chars": chars,
    }


def writeReport(path: Path, entries: dict[str, Entry], leaves, chars_=None) -> None:
    """Roots with how many characters use them (directly, and anywhere),
    counting only the exported characters when chars_ is given."""
    if chars_ is not None:
        entries = {c: e for c, e in entries.items() if c in chars_}
    direct = Counter()
    anywhere = Counter()
    for char, entry in entries.items():
        if entry.root is None:
            for part in set(componentChars(entry.default.tree)):
                if entries[part].root is not None:
                    direct[part] += 1
            for leaf in leaves[char]:
                anywhere[leaf] += 1
    rows = [
        (anywhere[c], direct[c], c, f"U+{ord(c):04X}", e.root, e.default.ids if e.default else "")
        for c, e in entries.items()
        if e.root is not None
    ]
    rows.sort(key=lambda r: (-r[0], -r[1], r[2]))
    with path.open("w", encoding="utf-8", newline="\n") as f:
        f.write("used_anywhere\tused_directly\tchar\tcode\treason\tdefault_ids\n")
        for row in rows:
            f.write("\t".join(str(x) for x in row) + "\n")


def build(idsPath: Path, rootsPath: Path | None):
    errors: list[str] = []
    entries = readIDS(idsPath, errors)
    # an entry whose sequences all failed to parse has nothing to break down
    force, never = readRootsList(rootsPath)
    warnings = markRoots(entries, force, never)
    return entries, errors, warnings


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--ids", type=Path, default=ROOT / "data-src" / "ids.txt")
    parser.add_argument("--roots", type=Path, default=ROOT / "data-src" / "roots.txt")
    parser.add_argument(
        "--out", type=Path, default=ROOT / "src" / "fontra_splitzi" / "plugin" / "data" / "ids.json"
    )
    parser.add_argument("--report", type=Path, default=ROOT / "data-src" / "roots-report.tsv")
    parser.add_argument(
        "--blocks",
        default="all",
        help="export only characters in these CJK Unified Ideographs blocks, "
        "comma separated, e.g. 'basic,ext-a' (plus the parts they use): "
        "all (default), " + ", ".join(BLOCKS),
    )
    args = parser.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        ranges = parseBlocks(args.blocks)
    except ValueError as e:
        parser.error(str(e))

    # roots are decided on the whole data set; only the export is filtered
    entries, errors, warnings = build(args.ids, args.roots)
    leaves = rootLeaves(entries)
    chars = selectChars(entries, ranges)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(toJSON(entries, chars), f, ensure_ascii=False, separators=(",", ":"))
    writeReport(args.report, entries, leaves, chars)

    for message in errors + warnings:
        print(message)
    counts = Counter(e.root for c, e in entries.items() if c in chars)
    if ranges:
        inside = sum(1 for c in chars if inBlocks(c, ranges))
        print(f"blocks {args.blocks}: {inside} characters, plus {len(chars) - inside} parts outside")
    print(f"{len(chars)} characters exported, {sum(v for k, v in counts.items() if k)} roots")
    for reason in ROOT_REASONS:
        print(f"  {reason:12} {counts.get(reason, 0)}")
    print(f"  {'(not root)':12} {counts.get(None, 0)}")
    print(f"{len(errors)} sequences skipped; wrote {args.out} and {args.report}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
