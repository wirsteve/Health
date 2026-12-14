/**
 * Splits chat text into plain, bold and italic runs for `**bold**` and `_italic_`.
 * Nothing else is interpreted, and callers render the runs as text nodes, so model
 * output can never inject HTML or links.
 */
export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

const TOKEN = /\*\*([^*\n]+?)\*\*|(?<![\p{L}\p{N}_])_([^_\n]+?)_(?![\p{L}\p{N}_])/gu;

export function inlineRuns(text: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) runs.push({ text: m[1], bold: true });
    else runs.push({ text: m[2]!, italic: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs;
}
