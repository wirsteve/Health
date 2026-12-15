import { describe, expect, it } from "vitest";
import { demoSvg, FLOOR_Y, placed, frameBox, skeleton, type Pose } from "@/lib/move-demo";
import { DEMOS } from "@/lib/demos";
import { EXERCISES } from "@/core/training/exercises";

describe("move drawings", () => {
  it("every exercise has a drawing, and every drawing is for a real exercise", () => {
    for (const key of Object.keys(EXERCISES)) expect(DEMOS[key], key).toBeDefined();
    for (const key of Object.keys(DEMOS)) expect(EXERCISES[key], key).toBeDefined();
  });

  it("each drawing has two or more positions pinned at the same joint", () => {
    for (const [key, d] of Object.entries(DEMOS)) {
      expect(d.frames.length, key).toBeGreaterThanOrEqual(2);
      expect(new Set(d.frames.map((f) => f.at.j)).size, key).toBe(1);
    }
  });

  it("nothing goes through the floor", () => {
    for (const [key, d] of Object.entries(DEMOS)) {
      if (d.noFloor) continue;
      const unused = new Set(d.hold === "kettlebell" ? ["db1", "db2"] : d.hold === "dumbbell" ? ["bell", "db2"] : d.hold === "dumbbells" ? ["bell"] : ["bell", "db1", "db2"]);
      for (const f of d.frames) for (const [j, p] of Object.entries(placed(d.view, f))) if (!unused.has(j)) expect(p.y, `${key} ${j}`).toBeLessThanOrEqual(FLOOR_Y + 1.5);
    }
  });

  it("draws valid markup with an animated and a still version, labelled for screen readers", () => {
    for (const [key, d] of Object.entries(DEMOS)) {
      const svg = demoSvg(d, EXERCISES[key]!.name);
      expect(svg, key).not.toMatch(/NaN|undefined|Infinity/);
      expect(svg).toContain('class="demo-anim"');
      expect(svg).toContain('class="demo-still"');
      expect(svg).toMatch(/aria-label="Moving drawing of /);
      expect(svg.match(/<svg/g)).toHaveLength(2);
      expect(svg.match(/<\/svg>/g)).toHaveLength(2);
      const b = frameBox(d);
      expect(b.w / b.h).toBeCloseTo(4 / 3, 2);
    }
  });

  it("escapes the move's name", () => {
    const d = Object.values(DEMOS)[0]!;
    expect(demoSvg(d, `A "move" <b>`)).toContain("A &quot;move&quot; &lt;b&gt;");
  });

  it("a bent spine bows the back up or down and leaves the ends where they were", () => {
    const fours: Pose = { trunk: 90, arm: [180, 180], leg: [180, 270, 270], at: { j: "hip", x: 0, y: 0 } };
    const flat = skeleton("side", fours);
    const cat = skeleton("side", { ...fours, spine: 7 });
    const cow = skeleton("side", { ...fours, spine: -6 });
    expect(flat.sp1!.y).toBeCloseTo(0);
    expect(cat.sp1!.y).toBeLessThan(-5); // up on screen
    expect(cow.sp2!.y).toBeGreaterThan(4); // the belly drops
    expect(cat.shoulder).toEqual(flat.shoulder);
    expect(cat.hip).toEqual(flat.hip);
    expect(DEMOS.cat_cow!.frames.map((f) => Math.sign(f.spine ?? 0))).toEqual([1, -1]);
  });
});
