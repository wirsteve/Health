export const LB_PER_KG = 2.2046226218;
export const CM_PER_IN = 2.54;

export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;
export const inToCm = (inches: number) => inches * CM_PER_IN;
export const cmToIn = (cm: number) => cm / CM_PER_IN;
export const feetInchesToCm = (feet: number, inches: number) => inToCm(feet * 12 + inches);
export const kmToMi = (km: number) => km * 0.621371;
export const mlToFlOz = (ml: number) => ml / 29.5735;

export const round = (n: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};
/** Round to the nearest `step` (e.g. 50 kcal). */
export const roundTo = (n: number, step: number) => Math.round(n / step) * step;
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function formatWeight(kg: number, units: "imperial" | "metric", digits = 1): string {
  return units === "imperial" ? `${round(kgToLb(kg), digits)} lb` : `${round(kg, digits)} kg`;
}
