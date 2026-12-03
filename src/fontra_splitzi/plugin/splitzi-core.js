// Pure logic for splitzi: reading ids.json, splitting characters into named
// components and siblings. No Fontra or DOM dependencies, so it
// runs under Node for the tests.
//
// ids.json (built by tools/build_data.py):
//   chars[char] = { root: true }                 never broken down
//   chars[char] = { ids: [seq, ...], alt: [...] }
// where seq is an IDS string, or [IDS, "tag,tag"] when it isn't tagged "."
// alone. IDS strings hold only IDCs, component characters and #(…) stroke
// chains.

export const DEPTH_DIRECT = "direct";
export const DEPTH_ROOTS = "roots";

const IDC_ARITY = new Map([
  ..."⿰⿱⿴⿵⿶⿷⿸⿹⿺⿻⿼⿽㇯".split("").map((c) => [c, 2]),
  ["⿲", 3],
  ["⿳", 3],
  ["⿾", 1],
  ["⿿", 1],
]);

// Position code of each part, per structure. null: the part takes the
// position of the structure it is in (⿾ mirrored, ⿿ rotated); "skip": the
// part isn't a component (the subtracted part of ㇯).
const SURROUND = ["SO", "SI"];
const POSITIONS = new Map([
  ["⿰", ["L", "R"]],
  ["⿱", ["T", "B"]],
  ["⿲", ["L", "", "R"]],
  ["⿳", ["T", "", "B"]],
  ["⿴", SURROUND],
  ["⿵", SURROUND],
  ["⿶", SURROUND],
  ["⿷", SURROUND],
  ["⿸", SURROUND],
  ["⿹", SURROUND],
  ["⿺", SURROUND],
  ["⿼", SURROUND],
  ["⿽", SURROUND],
  ["⿻", ["", ""]],
  ["⿾", [null]],
  ["⿿", [null]],
  ["㇯", ["", "skip"]],
]);

export const REGIONS = [".", "G", "H", "T", "J", "K", "V", "U"];

// --- IDS ---------------------------------------------------------------------

// A tree is a component character (string), {chain: "(…)"} or
// {idc, children: [...]}.
export function parseIDS(ids) {
  const tokens = [];
  const chars = [...ids];
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === "#") {
      let chain = "";
      for (i++; i < chars.length && chars[i] !== ")"; i++) {
        chain += chars[i];
      }
      tokens.push({ chain: chain + ")" });
    } else {
      tokens.push(chars[i]);
    }
  }
  let pos = 0;
  function node() {
    if (pos >= tokens.length) {
      throw new Error(`structure is missing parts in ${ids}`);
    }
    const token = tokens[pos++];
    if (typeof token === "string" && IDC_ARITY.has(token)) {
      const children = [];
      for (let i = 0; i < IDC_ARITY.get(token); i++) {
        children.push(node());
      }
      return { idc: token, children };
    }
    return token;
  }
  const tree = node();
  if (pos !== tokens.length) {
    throw new Error(`extra parts after the structure in ${ids}`);
  }
  return tree;
}

function seqParts(seq) {
  return typeof seq === "string" ? [seq, ["."]] : [seq[0], seq[1].split(",")];
}

// The sequence to use for a region: the first tagged with the region, else
// the first tagged ".", else the first.
export function chooseSequence(entry, region = ".") {
  const seqs = entry?.ids;
  if (!seqs?.length) {
    return null;
  }
  const parsed = seqs.map(seqParts);
  const pick =
    (region !== "." && parsed.find(([, tags]) => tags.includes(region))) ||
    parsed.find(([, tags]) => tags.includes(".")) ||
    parsed[0];
  return pick[0];
}

// --- glyph names ---------------------------------------------------------------

export function unicodeName(codePoint) {
  const hex = codePoint.toString(16).toUpperCase();
  return codePoint <= 0xffff ? `uni${hex.padStart(4, "0")}` : `u${hex.padStart(5, "0")}`;
}

export function componentGlyphName(char, position = "") {
  const name = unicodeName(char.codePointAt(0));
  return position ? `_comp_${position}.${name}` : `_comp.${name}`;
}

// --- splitting -----------------------------------------------------------------

export class SplitData {
  constructor(idsData) {
    this.chars = idsData.chars || {};
    this._treeCache = new Map();
  }

  isRoot(char) {
    const entry = this.chars[char];
    return !entry || !!entry.root || !entry.ids?.length;
  }

  has(char) {
    return char in this.chars;
  }

  tree(char, region = ".") {
    const key = `${region}\u0000${char}`;
    if (!this._treeCache.has(key)) {
      const ids = chooseSequence(this.chars[char], region);
      let tree = null;
      if (ids) {
        try {
          tree = parseIDS(ids);
        } catch (error) {
          tree = null;
        }
      }
      this._treeCache.set(key, tree);
    }
    return this._treeCache.get(key);
  }

  // The components of a character: [{char, position, name}], in order and
  // without duplicates. depth "direct": the characters its own sequence is
  // made of (想 -> 相 心); "roots": broken down until roots (想 -> 木 目 心).
  // A part's position comes from the innermost structure it is in. A root
  // character has no parts.
  parts(char, { region = ".", depth = DEPTH_DIRECT } = {}) {
    if (this.isRoot(char)) {
      return [];
    }
    const result = [];
    const seen = new Set();
    const visiting = new Set([char]);

    const visit = (tree, position) => {
      if (typeof tree === "string") {
        if (depth === DEPTH_ROOTS && !this.isRoot(tree) && !visiting.has(tree)) {
          const inner = this.tree(tree, region);
          if (inner) {
            visiting.add(tree);
            visit(inner, position);
            visiting.delete(tree);
            return;
          }
        }
        const name = componentGlyphName(tree, position);
        if (!seen.has(name)) {
          seen.add(name);
          result.push({ char: tree, position, name });
        }
        return;
      }
      if (!tree || tree.chain !== undefined) {
        return; // a stroke chain is a shape with no character: no component
      }
      const positions = POSITIONS.get(tree.idc) || [];
      tree.children.forEach((child, index) => {
        const childPosition = positions[index];
        if (childPosition === "skip") {
          return;
        }
        visit(child, childPosition === null ? position : childPosition ?? "");
      });
    };

    const tree = this.tree(char, region);
    if (tree) {
      visit(tree, "");
    }
    return result;
  }
}

// The glyph name to use for a component: the positioned name if the font has
// it, else the position-less one if the font has that, else null.
export function existingComponentGlyph(part, glyphMap) {
  if (part.name in glyphMap) {
    return part.name;
  }
  const plain = componentGlyphName(part.char);
  return plain in glyphMap ? plain : null;
}

// --- siblings ------------------------------------------------------------------

// Index: component name -> characters (of `chars`) that have it.
export function buildPartIndex(data, chars, options) {
  const index = new Map();
  for (const char of chars) {
    for (const part of data.parts(char, options)) {
      let list = index.get(part.name);
      if (!list) {
        index.set(part.name, (list = []));
      }
      list.push(char);
    }
  }
  return index;
}

// For each component of `char`: the other characters of the index that have
// the same component (same character, same position).
export function siblings(data, char, partIndex, options) {
  return data.parts(char, options).map((part) => ({
    part,
    chars: (partIndex.get(part.name) || []).filter((c) => c !== char),
  }));
}
