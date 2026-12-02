/**
 * Pure numeric utilities for deterministic rounding and bounded input clamping.
 * Centralizes range enforcement shared across Indoor, Impact, Family, and Community modules.
 */

/**
 * Round `value` to `digits` decimal places using symmetric standard rounding.
 */
export function roundTo(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Clamp a numeric or string input into `[min, max]`.
 * Falls back to `fallback` (also clamped into `[min, max]`) when input is not finite.
 */
export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  const candidate = Number.isFinite(parsed) ? parsed : fallback;
  return Math.min(max, Math.max(min, candidate));
}

/**
 * Clamp a numeric or string input to an integer within `[min, max]`.
 */
export function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const parsed = typeof value === "number" ? value : Number(value);
  const candidate = Number.isFinite(parsed) ? Math.round(parsed) : Math.round(fallback);
  return Math.min(max, Math.max(min, candidate));
}
