/**
 * Preview sheet for the move drawings: each move's positions and the point
 * halfway between them, to check by eye. `pnpm exec tsx scripts/demo-sheet.ts [keys...]`
 * writes dist/demo-sheet.html.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { DEMOS } from "../src/lib/demos";
import { poseSvg, demoSvg } from "../src/lib/move-demo";
import { EXERCISES } from "../src/core/training/exercises";

const only = process.argv.slice(2);
const keys = Object.keys(EXERCISES).filter((k) => !only.length || only.includes(k));
const cell = (svg: string, label: string) => `<figure><div class="f">${svg}</div><figcaption>${label}</figcaption></figure>`;
const rows = keys.map((k) => {
  const d = DEMOS[k];
  const name = EXERCISES[k]!.name;
  if (!d) return `<section class="missing"><h2>${k}</h2><p>No drawing yet</p></section>`;
  const cells = d.frames.flatMap((_, i) => [cell(poseSvg(d, i), `pose ${i + 1}`), cell(poseSvg(d, i, 0.5), `halfway ${i + 1}→${((i + 1) % d.frames.length) + 1}`)]);
  return `<section><h2>${k} <small>${name}</small></h2><div class="row">${cells.join("")}<figure><div class="f">${demoSvg(d, name)}</div><figcaption>animated</figcaption></figure></div></section>`;
});
const out = process.env.OUT ?? "dist/demo-sheet.html";
mkdirSync(out.replace(/\/[^/]*$/, "") || ".", { recursive: true });
writeFileSync(
  out,
  `<!doctype html><meta charset="utf-8"><style>body{font:13px system-ui;margin:12px;color:#1d2b26}section{margin:0 0 10px;border-bottom:1px solid #ddd}h2{font-size:14px;margin:4px 0}small{font-weight:400;color:#666}.row{display:flex;flex-wrap:wrap;gap:6px}figure{margin:0}.f{width:200px;height:150px;border:1px solid #eee}.f svg{width:100%;height:100%}.demo-still{display:none}figcaption{font-size:11px;color:#888}.missing{color:#a33}</style>${rows.join("")}`,
);
console.log(`wrote ${out} (${keys.length} moves, ${keys.filter((k) => DEMOS[k]).length} drawn)`);
