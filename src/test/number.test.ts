import { describe, expect, it } from "vitest";
import { clampInt, clampNumber, roundTo } from "@/lib/domain/number";

describe("roundTo", () => {
  it("rounds to 1 decimal place by default", () => {
    expect(roundTo(1.234)).toBe(1.2);
    expect(roundTo(1.25)).toBe(1.3);
  });

  it("rounds to specified precision", () => {
    expect(roundTo(3.14159, 3)).toBe(3.142);
    expect(roundTo(3.6, 0)).toBe(4);
  });
});

describe("clampNumber", () => {
  it("keeps finite values within bounds", () => {
    expect(clampNumber("12.5", 4, 200, 14)).toBe(12.5);
    expect(clampNumber(10, 4, 200, 14)).toBe(10);
  });

  it("clamps below min to min (fixes prior lower-bound bypass)", () => {
    expect(clampNumber("1", 4, 200, 14)).toBe(4);
    expect(clampNumber(-5, 2, 6, 2.8)).toBe(2);
  });

  it("clamps above max to max", () => {
    expect(clampNumber("999", 4, 200, 14)).toBe(200);
  });

  it("uses fallback for non-finite inputs", () => {
    expect(clampNumber("abc", 4, 200, 14)).toBe(14);
    expect(clampNumber(NaN, 4, 200, 14)).toBe(14);
    expect(clampNumber(Infinity, 4, 200, 14)).toBe(14);
  });
});

describe("clampInt", () => {
  it("rounds and clamps integer inputs", () => {
    expect(clampInt("3.7", 0, 7, 5)).toBe(4);
    expect(clampInt(-2, 0, 7, 5)).toBe(0);
    expect(clampInt(99, 0, 7, 5)).toBe(7);
  });

  it("falls back cleanly on invalid input", () => {
    expect(clampInt("invalid", 1, 100, 50)).toBe(50);
  });
});
