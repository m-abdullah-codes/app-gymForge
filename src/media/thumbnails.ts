/** Bundled first-frame thumbnails keyed by exercise slug. */
import type { ImageSource } from "expo-image";
import { EXERCISE_THUMB_MANIFEST } from "./exercise-thumb-manifest";

export function thumbSource(slug: string): ImageSource | null {
  return EXERCISE_THUMB_MANIFEST[slug] ?? null;
}
