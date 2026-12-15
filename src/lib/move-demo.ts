/**
 * Animated drawings that show how to do a move: a simple figure that moves
 * slowly between the start and finish positions, drawn from joint angles.
 * We draw our own instead of using photos or videos we can't license or
 * check (D-045). Pure: returns SVG markup from the data in
 * move-demo-poses.ts, so the phone app and the hosted app draw the same thing.
 *
 * Angles are absolute directions in degrees: 0 points up, 90 points the way
 * the figure faces (screen right in the side view; the figure's left arm
 * goes to screen right in the front view), 180 points down, 270 points back.
 */

export type Joint = "hip" | "shoulder" | "head" | "elbow" | "hand" | "knee" | "ankle" | "toe" | "elbow2" | "hand2" | "knee2" | "ankle2" | "toe2";

export interface Pose {
  /** Hip to shoulder. */
  trunk: number;
  /**
   * How far the back bows away from a straight line, at its middle. Positive
   * rounds toward the trunk direction minus 90° (on hands and knees facing
   * right: up, as in "cat"), negative the other way ("cow"). Default 0.
   */
  spine?: number;
  /** Neck and head. Defaults to the trunk. */
  head?: number;
  /** Near arm (side view) or the arm on screen right (front view): upper arm, forearm. */
  arm: [number, number];
  /** The other arm. Defaults to the near arm (side) or its mirror (front). */
  arm2?: [number, number];
  /** Near leg: thigh, shin, foot. */
  leg: [number, number, number];
  /** The other leg. Defaults to the near leg (side) or its mirror (front). */
  leg2?: [number, number, number];
  /** Which joint is pinned where, in a 160 × 120 frame with the floor at y = 112. */
  at: { j: Joint; x: number; y: number };
}

export type Prop =
  | { k: "chair"; x: number } // side view, seat's front edge at x, facing right
  | { k: "wall"; x: number }
  | { k: "counter"; x: number; y: number } // a table or counter top from x to x + 34 at height y
  | { k: "post"; x: number; y: number } // something to hold: a door frame, the bike's handlebars
  | { k: "mat" }
  | { k: "bike"; x: number }; // side view, facing right: saddle top at (x, 64), handlebars at (x + 36, 52), crank at (x + 12, 92)

export interface MoveDemo {
  view: "side" | "front";
  /** Two or more positions; the drawing loops through them in order. */
  frames: Pose[];
  props?: Prop[];
  /** Weights in the hands. A kettlebell is held in both hands at the near hand. */
  hold?: "dumbbell" | "dumbbells" | "kettlebell";
  /** Seen from above (lying face down, arms sweeping): no floor line. */
  noFloor?: boolean;
  /** Seconds to move between positions (default 1.2) and to pause at each (default 0.7). */
  tempo?: number;
  pause?: number;
}

export const FLOOR_Y = 112;
const L = { trunk: 34, neck: 4, headR: 7, uArm: 19, fArm: 17, thigh: 27, shin: 26, foot: 9, shoulderHalf: 9, hipHalf: 6, footFront: 5 };

type P = { x: number; y: number };
const dir = (deg: number): P => ({ x: Math.sin((deg * Math.PI) / 180), y: -Math.cos((deg * Math.PI) / 180) });
const add = (a: P, deg: number, len: number): P => {
  const d = dir(deg);
  return { x: a.x + d.x * len, y: a.y + d.y * len };
};

/** Every point the drawing needs, before pinning. */
export function skeleton(view: MoveDemo["view"], p: Pose): Record<string, P> {
  const head = p.head ?? p.trunk;
  const hip = { x: 0, y: 0 };
  const top = add(hip, p.trunk, L.trunk);
  const mirror = (a: number[]) => a.map((v) => 360 - v);
  const arm2 = p.arm2 ?? (view === "front" ? (mirror(p.arm) as [number, number]) : p.arm);
  const leg2 = p.leg2 ?? (view === "front" ? (mirror(p.leg) as [number, number, number]) : p.leg);
  const sh1 = view === "front" ? add(top, p.trunk + 90, L.shoulderHalf) : top;
  const sh2 = view === "front" ? add(top, p.trunk - 90, L.shoulderHalf) : top;
  const hp1 = view === "front" ? add(hip, p.trunk + 90, L.hipHalf) : hip;
  const hp2 = view === "front" ? add(hip, p.trunk - 90, L.hipHalf) : hip;
  const footLen = view === "front" ? L.footFront : L.foot;
  const neck = add(top, head, L.neck);
  // Points along the back, pushed sideways by the spine's bow (a parabola, 0 at the hip and shoulder).
  const bow = (t: number) => add({ x: hip.x + (top.x - hip.x) * t, y: hip.y + (top.y - hip.y) * t }, p.trunk - 90, (p.spine ?? 0) * 4 * t * (1 - t));
  const elbow = add(sh1, p.arm[0], L.uArm);
  const hand = add(elbow, p.arm[1], L.fArm);
  const elbow2 = add(sh2, arm2[0], L.uArm);
  const hand2 = add(elbow2, arm2[1], L.fArm);
  const knee = add(hp1, p.leg[0], L.thigh);
  const ankle = add(knee, p.leg[1], L.shin);
  const toe = add(ankle, p.leg[2], footLen);
  const knee2 = add(hp2, leg2[0], L.thigh);
  const ankle2 = add(knee2, leg2[1], L.shin);
  const toe2 = add(ankle2, leg2[2], footLen);
  return {
    hip, sp1: bow(1 / 3), sp2: bow(2 / 3), shoulder: top, sh1, sh2, hp1, hp2, neck, head: add(neck, head, L.headR),
    elbow, hand, elbow2, hand2, knee, ankle, toe, knee2, ankle2, toe2,
    bell: add(hand, p.arm[1], 8), db1: add(hand, p.arm[1], 1), db2: add(hand2, arm2[1], 1),
  };
}

/** The points of a pose, pinned to its anchor. */
export function placed(view: MoveDemo["view"], p: Pose): Record<string, P> {
  const s = skeleton(view, p);
  const a = s[p.at.j]!;
  const dx = p.at.x - a.x;
  const dy = p.at.y - a.y;
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { x: v.x + dx, y: v.y + dy }]));
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
function mix(a: Pose, b: Pose, t: number): Pose {
  const m2 = <T extends number[]>(x: T, y: T) => x.map((v, i) => lerp(v, y[i]!, t)) as T;
  return {
    trunk: lerp(a.trunk, b.trunk, t),
    ...(a.spine || b.spine ? { spine: lerp(a.spine ?? 0, b.spine ?? 0, t) } : {}),
    head: lerp(a.head ?? a.trunk, b.head ?? b.trunk, t),
    arm: m2(a.arm, b.arm),
    ...(a.arm2 || b.arm2 ? { arm2: m2(a.arm2 ?? a.arm, b.arm2 ?? b.arm) } : {}),
    leg: m2(a.leg, b.leg),
    ...(a.leg2 || b.leg2 ? { leg2: m2(a.leg2 ?? a.leg, b.leg2 ?? b.leg) } : {}),
    at: { j: a.at.j, x: lerp(a.at.x, b.at.x, t), y: lerp(a.at.y, b.at.y, t) },
  };
}

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const path = (s: Record<string, P>, keys: string[]) => keys.map((k, i) => `${i ? "L" : "M"}${n(s[k]!.x)} ${n(s[k]!.y)}`).join(" ");

interface Part {
  keys: string[];
  width: number;
  far?: boolean;
}
function parts(view: MoveDemo["view"]): Part[] {
  return view === "front"
    ? [
        { keys: ["hp2", "knee2", "ankle2", "toe2"], width: 8 },
        { keys: ["hp1", "knee", "ankle", "toe"], width: 8 },
        { keys: ["hp2", "hp1"], width: 9 },
        { keys: ["hip", "shoulder"], width: 11 },
        { keys: ["sh2", "sh1"], width: 8 },
        { keys: ["sh2", "elbow2", "hand2"], width: 6 },
        { keys: ["sh1", "elbow", "hand"], width: 6 },
        { keys: ["shoulder", "neck"], width: 5 },
      ]
    : [
        { keys: ["shoulder", "elbow2", "hand2"], width: 6, far: true },
        { keys: ["hip", "knee2", "ankle2", "toe2"], width: 8, far: true },
        { keys: ["hip", "knee", "ankle", "toe"], width: 8 },
        { keys: ["hip", "sp1", "sp2", "shoulder"], width: 11 },
        { keys: ["shoulder", "neck"], width: 5 },
        { keys: ["shoulder", "elbow", "hand"], width: 6 },
      ];
}

function propSvg(p: Prop): string {
  const line = (d: string, w = 2.5) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity=".35"/>`;
  switch (p.k) {
    case "chair":
      return line(`M${p.x - 24} ${FLOOR_Y} V84 H${p.x} V${FLOOR_Y} M${p.x - 24} 84 V54`, 3);
    case "wall":
      return line(`M${p.x} ${FLOOR_Y} V8`, 4);
    case "counter":
      return line(`M${p.x} ${p.y} H${p.x + 34} M${p.x + 4} ${p.y} V${FLOOR_Y} M${p.x + 30} ${p.y} V${FLOOR_Y}`, 3);
    case "post":
      return line(`M${p.x} ${FLOOR_Y} V${p.y}`, 4);
    case "mat":
      return line(`M14 ${FLOOR_Y - 1.5} H146`, 3);
    case "bike":
      return line(`M${p.x - 8} 64 H${p.x + 6} M${p.x} 64 L${p.x + 12} 92 L${p.x + 40} 96 M${p.x + 36} 52 H${p.x + 44} M${p.x + 36} 52 L${p.x + 40} 96 M${p.x + 12} 92 L${p.x + 6} ${FLOOR_Y} M${p.x + 40} 96 L${p.x + 46} ${FLOOR_Y} M${p.x - 6} ${FLOOR_Y} H${p.x + 54}`, 3) + `<circle cx="${p.x + 40}" cy="96" r="11" fill="none" stroke="currentColor" stroke-width="3" opacity=".35"/>`;
  }
}

function figure(view: MoveDemo["view"], s: Record<string, P>, hold: MoveDemo["hold"]): string {
  const ps = parts(view)
    .map((p) => `<path d="${path(s, p.keys)}" fill="none" stroke="currentColor" stroke-width="${p.width}" stroke-linecap="round" stroke-linejoin="round"${p.far ? ' opacity=".35"' : ""}/>`)
    .join("");
  const head = `<circle cx="${n(s.head!.x)}" cy="${n(s.head!.y)}" r="${L.headR}" fill="currentColor"/>`;
  return ps + head + holds(s, hold);
}

function holds(s: Record<string, P>, hold: MoveDemo["hold"]): string {
  const dot = (k: string, r: number) => `<circle cx="${n(s[k]!.x)}" cy="${n(s[k]!.y)}" r="${r}" fill="currentColor"/>`;
  if (hold === "kettlebell") return dot("bell", 6.5);
  if (hold === "dumbbell") return dot("db1", 4.5);
  if (hold === "dumbbells") return dot("db1", 4.5) + dot("db2", 4.5);
  return "";
}

/** The animated parts: the same elements as figure(), with SMIL values over one loop. */
function animated(d: MoveDemo): string {
  const tempo = d.tempo ?? 1.2;
  const pause = d.pause ?? 0.7;
  const steps = 10;
  const frames: { t: number; s: Record<string, P> }[] = [];
  let t = 0;
  d.frames.forEach((a, i) => {
    const b = d.frames[(i + 1) % d.frames.length]!;
    frames.push({ t, s: placed(d.view, a) });
    t += pause;
    for (let k = 0; k < steps; k++) {
      frames.push({ t, s: placed(d.view, mix(a, b, ease(k / steps))) });
      t += tempo / steps;
    }
  });
  frames.push({ t, s: placed(d.view, d.frames[0]!) });
  const total = t;
  const keyTimes = frames.map((f) => (f.t / total).toFixed(4)).join(";");
  const anim = (attr: string, vals: string[]) => `<animate attributeName="${attr}" dur="${n(total)}s" repeatCount="indefinite" calcMode="linear" keyTimes="${keyTimes}" values="${vals.join(";")}"/>`;
  const ps = parts(d.view)
    .map((p) => {
      const first = path(frames[0]!.s, p.keys);
      return `<path d="${first}" fill="none" stroke="currentColor" stroke-width="${p.width}" stroke-linecap="round" stroke-linejoin="round"${p.far ? ' opacity=".35"' : ""}>${anim("d", frames.map((f) => path(f.s, p.keys)))}</path>`;
    })
    .join("");
  const circle = (k: string, r: number) => `<circle cx="${n(frames[0]!.s[k]!.x)}" cy="${n(frames[0]!.s[k]!.y)}" r="${r}" fill="currentColor">${anim("cx", frames.map((f) => n(f.s[k]!.x)))}${anim("cy", frames.map((f) => n(f.s[k]!.y)))}</circle>`;
  const held = d.hold === "kettlebell" ? circle("bell", 6.5) : d.hold === "dumbbell" ? circle("db1", 4.5) : d.hold === "dumbbells" ? circle("db1", 4.5) + circle("db2", 4.5) : "";
  return ps + circle("head", L.headR) + held;
}

/** One position, or a point between two, as a still drawing (for the preview sheet and the still version). */
export function poseSvg(d: MoveDemo, i: number, t = 0): string {
  const a = d.frames[i % d.frames.length]!;
  const b = d.frames[(i + 1) % d.frames.length]!;
  const box = frameBox(d);
  return `<svg viewBox="${vb(box)}">${d.noFloor ? "" : floorIn(box)}${(d.props ?? []).map(propSvg).join("")}${figure(d.view, placed(d.view, mix(a, b, t)), d.hold)}</svg>`;
}

/** A 4:3 view box that fits the figure in every position, its props and some floor. */
export function frameBox(d: MoveDemo): { x: number; y: number; w: number; h: number } {
  const xs: number[] = [];
  const ys: number[] = d.noFloor ? [] : [FLOOR_Y + 4];
  d.frames.forEach((a, i) => {
    const b = d.frames[(i + 1) % d.frames.length]!;
    for (const t of [0, 0.25, 0.5, 0.75]) {
      for (const pt of Object.values(placed(d.view, mix(a, b, t)))) {
        xs.push(pt.x);
        ys.push(pt.y);
      }
    }
  });
  for (const p of d.props ?? []) {
    if (p.k === "chair") xs.push(p.x - 24, p.x), ys.push(54);
    if (p.k === "wall") xs.push(p.x);
    if (p.k === "counter") xs.push(p.x, p.x + 34), ys.push(p.y);
    if (p.k === "post") xs.push(p.x), ys.push(p.y);
    if (p.k === "bike") xs.push(p.x - 8, p.x + 54), ys.push(52);
  }
  const pad = 12;
  let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + (d.noFloor ? pad : 0);
  let w = x1 - x0, h = y1 - y0;
  if (w / h < 4 / 3) { const nw = (h * 4) / 3; x0 -= (nw - w) / 2; w = nw; } else { const nh = (w * 3) / 4; y0 -= nh - h; h = nh; }
  if (w < 96) { const k = 96 / w; x0 -= (w * k - w) / 2; y0 -= h * k - h; w *= k; h *= k; }
  x1 = x0 + w; y1 = y0 + h;
  return { x: x0, y: y0, w, h };
}
const vb = (b: { x: number; y: number; w: number; h: number }) => `${n(b.x)} ${n(b.y)} ${n(b.w)} ${n(b.h)}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const floorIn = (b: { x: number; w: number }) => `<path d="M${n(b.x)} ${FLOOR_Y + 1} H${n(b.x + b.w)}" stroke="currentColor" stroke-width="2" opacity=".25"/>`;

/**
 * The drawing for a move: an animated version and a still one (start and
 * finish side by side) for people who turn motion off. The page shows one
 * of them with the `demo-anim` and `demo-still` classes.
 */
export function demoSvg(d: MoveDemo, name: string): string {
  const props = (d.props ?? []).map(propSvg).join("");
  const box = frameBox(d);
  const anim = `<svg class="demo-anim" viewBox="${vb(box)}" role="img" aria-label="${esc(`Moving drawing of ${name}: start and finish positions`)}">${d.noFloor ? "" : floorIn(box)}${props}${animated(d)}</svg>`;
  const shown = d.frames.slice(0, 3);
  const still = `<svg class="demo-still" viewBox="${n(box.x)} ${n(box.y)} ${n(box.w * shown.length)} ${n(box.h)}" role="img" aria-label="${esc(`Drawing of ${name}: ${shown.length === 2 ? "start and finish" : "each"} position, left to right`)}">${shown
    .map((f, i) => `<g transform="translate(${n(box.w * i)} 0)">${d.noFloor ? "" : floorIn(box)}${props}${figure(d.view, placed(d.view, f), d.hold)}</g>`)
    .join("")}</svg>`;
  return `<div class="demo">${anim}${still}</div>`;
}
