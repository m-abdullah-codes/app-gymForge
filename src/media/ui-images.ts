/** Bundled marketing / UI photos keyed by usage site. */
import type { ImageSource } from "expo-image";

export type UiImageKey =
  | "membership-card"
  | "card-front"
  | "card-back"
  | "workout-page-card"
  | "meal-plan-card"
  | "community-post-biceps"
  | "community-suana"
  | "community-post-gym-crew";

const UI_IMAGE_MANIFEST: Record<UiImageKey, ImageSource> = {
  "membership-card": require("../../assets/images/membership-card.jpg"),
  "card-front": require("../../assets/images/card-front.png"),
  "card-back": require("../../assets/images/card-back.png"),
  "workout-page-card": require("../../assets/images/workout-page-card.jpg"),
  "meal-plan-card": require("../../assets/images/meal-plan-card.jpg"),
  "community-post-biceps": require("../../assets/images/community-post-biceps.jpg"),
  "community-suana": require("../../assets/images/community-suana.jpg"),
  "community-post-gym-crew": require("../../assets/images/community-post-gym-crew.jpg"),
};

export function uiImageSource(key: UiImageKey): ImageSource {
  return UI_IMAGE_MANIFEST[key];
}
