/** Finds passages of text and measures them, whatever the elements they go through. */

const IGNORED = 'script, style, noscript, template, svg, textarea';
/** Elements that start on a new line: the text before and after them does not touch. */
const SEPARATORS = new Set(('ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 '
  + 'HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TD TH TR UL').split(' '));

interface Place {
  node: Text;
  offset: number;
}

function isReadable(element: Element): boolean {
  return !element.matches(IGNORED) && element.checkVisibility?.({ visibilityProperty: true }) !== false;
}

/** Text as it reads on screen: line breaks and indentation of the source count as one space. */
function readText(root: Element): { text: string; places: (Place | undefined)[] } {
  const places: (Place | undefined)[] = [];
  const characters: string[] = [];
  const add = (character: string, place?: Place) => {
    const isSpace = /\s/.test(character);
    if (!isSpace || (characters.length && characters[characters.length - 1] !== ' ')) {
      characters.push(isSpace ? ' ' : character);
      places.push(place);
    }
  };
  const read = (parent: Element) => {
    for (const child of parent.childNodes) {
      if (child instanceof Text) {
        for (let offset = 0; offset < child.length; offset++) {
          add(child.data[offset], { node: child, offset });
        }
      } else if (child instanceof Element && isReadable(child)) {
        const isSeparator = SEPARATORS.has(child.tagName);
        if (isSeparator) {
          add(' ');
        }
        read(child);
        if (isSeparator) {
          add(' ');
        }
      }
    }
  };
  read(root);
  return { text: characters.join(''), places };
}

export function findPassages(root: Element, search: string, occurrence: number | 'all' = 1): Range[] {
  const wanted = search.replace(/\s+/g, ' ').trim();
  if (!wanted) {
    return [];
  }
  const { text, places } = readText(root);
  const ranges: Range[] = [];
  let found = 0;
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
    found++;
    if (occurrence !== 'all' && found !== occurrence) {
      continue;
    }
    const start = places[at];
    const end = places[at + wanted.length - 1];
    if (!start || !end) {
      continue;
    }
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset + 1);
    ranges.push(range);
    if (occurrence !== 'all') {
      break;
    }
  }
  return ranges;
}

function textNodes(root: Node): Text[] {
  if (root instanceof Text) {
    return [root];
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest(IGNORED)) {
      nodes.push(node);
    }
  }
  return nodes;
}

/** One box per line of text on screen. */
export function lineBoxes(range: Range): DOMRect[] {
  const lines: DOMRect[] = [];
  for (const node of textNodes(range.commonAncestorContainer)) {
    if (!range.intersectsNode(node)) {
      continue;
    }
    const part = document.createRange();
    part.setStart(node, node === range.startContainer ? range.startOffset : 0);
    part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
    // jsdom does not measure ranges.
    for (const box of part.getClientRects?.() ?? []) {
      if (box.width) {
        addToLines(lines, box);
      }
    }
  }
  return lines;
}

function addToLines(lines: DOMRect[], box: DOMRect): void {
  const index = lines.findIndex((line) => {
    const shared = Math.min(line.bottom, box.bottom) - Math.max(line.top, box.top);
    const space = Math.max(box.left - line.right, line.left - box.right);
    const height = Math.min(line.height, box.height);
    return shared > height / 2 && space < height;
  });
  if (index < 0) {
    lines.push(box);
  } else {
    lines[index] = union([lines[index], box]);
  }
}

export function union(boxes: DOMRect[]): DOMRect {
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}
