/** Every move's drawing, by exercise key. Each file is one group of moves. */
import type { MoveDemo } from "../move-demo";
import { CORE } from "./core";
import { LOWER } from "./lower";
import { STRETCH } from "./stretch";
import { UPPER } from "./upper";
import { WARMUP } from "./warmup";

export const DEMOS: Record<string, MoveDemo> = { ...LOWER, ...UPPER, ...CORE, ...WARMUP, ...STRETCH };

export function getDemo(exerciseKey: string): MoveDemo | undefined {
  return DEMOS[exerciseKey];
}
