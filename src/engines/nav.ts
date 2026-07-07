import { router } from "expo-router";

/** Close a pushed/modal screen; falls back to the tabs root if the stack is
 *  empty (deep link / web URL entry). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)/workouts");
}
