import { describe, expect, it } from "vitest";
import { inlineRuns } from "@/lib/inline-markup";

describe("inlineRuns", () => {
  it("splits bold and italic runs", () => {
    expect(inlineRuns("**Resistance** — how hard.\n\n_Why it matters:_ effort")).toEqual([
      { text: "Resistance", bold: true },
      { text: " — how hard.\n\n" },
      { text: "Why it matters:", italic: true },
      { text: " effort" },
    ]);
  });
  it("leaves plain text, snake_case and unmatched markers alone", () => {
    expect(inlineRuns("plain")).toEqual([{ text: "plain" }]);
    expect(inlineRuns("use snake_case_names here")).toEqual([{ text: "use snake_case_names here" }]);
    expect(inlineRuns("2 * 3 ** 4")).toEqual([{ text: "2 * 3 ** 4" }]);
  });
  it("never produces markup, only text", () => {
    const runs = inlineRuns("**<img src=x onerror=alert(1)>**");
    expect(runs).toEqual([{ text: "<img src=x onerror=alert(1)>", bold: true }]);
  });
});
