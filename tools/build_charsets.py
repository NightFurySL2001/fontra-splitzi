"""Build splitzi's character sets (to filter the panel's lists) from Unicode's Unihan data.

Usage::

    python tools/build_charsets.py [--unihan path/to/Unihan.zip or folder]
                                   [--out src/fontra_splitzi/plugin/data/charsets.json]

Without --unihan, Unihan.zip is downloaded from unicode.org. Unihan is Unicode
data (https://www.unicode.org/terms_of_use.html).

Output: {"format": 1, "sets": [{"id", "label", "labelZh", "chars"}]}, where
chars is a string of the set's characters in code point order.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UNIHAN_URL = "https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip"

# (id, Unihan field, English label, Chinese label)
SETS = [
    ("gb2312", "kGB0", "GB 2312", "GB 2312"),
    ("tghz2013", "kTGHZ2013", "Table of General Standard Chinese Characters (2013)", "通用规范汉字表"),
    ("big5", "kBigFive", "Big5", "Big5"),
    ("joyo", "kJoyoKanji", "Jōyō kanji", "常用汉字（日本）"),
    ("jis0208", "kJis0", "JIS X 0208", "JIS X 0208"),
]


def readUnihanLines(source: Path | None):
    """Yield the lines of every Unihan_*.txt in a zip file or a folder."""
    if source is None:
        print(f"downloading {UNIHAN_URL}")
        with urllib.request.urlopen(UNIHAN_URL) as response:
            source = io.BytesIO(response.read())
    if isinstance(source, Path) and source.is_dir():
        for path in sorted(source.glob("Unihan_*.txt")):
            yield from path.read_text(encoding="utf-8").splitlines()
        return
    with zipfile.ZipFile(source) as archive:
        for name in sorted(archive.namelist()):
            if name.startswith("Unihan_") and name.endswith(".txt"):
                yield from archive.read(name).decode("utf-8").splitlines()


def collectSets(lines) -> dict[str, set[int]]:
    fields = {field: setId for setId, field, _, _ in SETS}
    result: dict[str, set[int]] = {setId: set() for setId, *_ in SETS}
    for line in lines:
        if not line.startswith("U+"):
            continue
        parts = line.split("\t")
        if len(parts) >= 3 and parts[1] in fields:
            result[fields[parts[1]]].add(int(parts[0][2:], 16))
    return result


def toJSON(sets: dict[str, set[int]]) -> dict:
    return {
        "format": 1,
        "source": "Unicode Unihan database (https://www.unicode.org/terms_of_use.html)",
        "sets": [
            {
                "id": setId,
                "label": label,
                "labelZh": labelZh,
                "chars": "".join(chr(cp) for cp in sorted(sets[setId])),
            }
            for setId, _, label, labelZh in SETS
        ],
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--unihan", type=Path, help="Unihan.zip or a folder of Unihan_*.txt")
    parser.add_argument(
        "--out",
        type=Path,
        default=ROOT / "src" / "fontra_splitzi" / "plugin" / "data" / "charsets.json",
    )
    args = parser.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")

    sets = collectSets(readUnihanLines(args.unihan))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(toJSON(sets), f, ensure_ascii=False, separators=(",", ":"))
    for setId, _, label, _ in SETS:
        print(f"  {label:55} {len(sets[setId]):6}")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
