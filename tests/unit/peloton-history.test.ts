import { describe, expect, it } from "vitest";
import { classTypeOf, pelotonFavourites, type PastClass } from "@/core/training/peloton-history";

const c = (date: string, discipline: string, instructor: string | null, title: string | null, minutes = 20): PastClass => ({ date, discipline, instructor, title, minutes });

describe("Peloton favourites", () => {
  it("strips the length from a class title", () => {
    expect(classTypeOf("20 min Low Impact Ride")).toBe("Low Impact Ride");
    expect(classTypeOf("5 minute Arms Toning")).toBe("Arms Toning");
    expect(classTypeOf("Just Ride")).toBe("Just Ride");
    expect(classTypeOf(null)).toBeNull();
  });

  it("ranks instructors per discipline and needs at least two classes", () => {
    const f = pelotonFavourites([
      c("2026-12-01", "cycling", "Coach A", "20 min Low Impact Ride"),
      c("2026-12-03", "cycling", "Coach A", "30 min Pop Ride", 30),
      c("2026-12-05", "cycling", "Coach A", "20 min Low Impact Ride"),
      c("2026-12-06", "cycling", "Coach B", "20 min Low Impact Ride"),
      c("2026-12-07", "cycling", "Coach B", "20 min Climb Ride"),
      c("2026-12-08", "cycling", "Coach C", "20 min Climb Ride"),
      c("2026-12-09", "strength", "Coach D", "10 min Full Body Strength", 10),
      c("2026-12-10", "strength", "Coach D", "10 min Full Body Strength", 10),
    ], "2026-12-15");
    expect(f.total).toBe(8);
    expect(f.disciplines[0]).toEqual({ name: "cycling", count: 6 });
    expect(f.instructors.cycling).toEqual([{ name: "Coach A", count: 3 }, { name: "Coach B", count: 2 }]);
    expect(f.instructors.strength).toEqual([{ name: "Coach D", count: 2 }]);
    expect(f.classTypes[0]).toEqual({ name: "Low Impact Ride", count: 3 });
    expect(f.classTypes.map((x) => x.name)).not.toContain("Pop Ride");
    expect(f.usualMinutes.cycling).toBe(20);
  });

  it("ignores classes outside the window, in the future, or with no length", () => {
    const f = pelotonFavourites([
      c("2025-01-01", "cycling", "Old Coach", "Ride"),
      c("2025-01-02", "cycling", "Old Coach", "Ride"),
      c("2026-12-20", "cycling", "Future", "Ride"),
      c("2026-12-10", "cycling", "Zero", "Ride", 0),
    ], "2026-12-15");
    expect(f.total).toBe(0);
    expect(f.instructors).toEqual({});
  });
});
