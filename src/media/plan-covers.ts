/** Bundled plan cover photos keyed by internal plan name (`plan.plan`). */
import type { ImageSource } from "expo-image";

const PLAN_COVER_MANIFEST: Record<string, ImageSource> = {
  "PHUL — Power Hypertrophy Upper Lower": require("../../assets/images/plan-covers/Powerhouse.jpg"),
  "M&S Full Body Workout Routine": require("../../assets/images/plan-covers/Kickstart.jpg"),
  "Jason Blaha ICF 5x5 (Novice)": require("../../assets/images/plan-covers/Strong Start.jpg"),
  "Bill Starr 5x5 (Intermediate)": require("../../assets/images/plan-covers/Strength Engine.jpg"),
  "3 Day PPL for Beginners": require("../../assets/images/plan-covers/PPL Kickoff.jpg"),
  "SHUL — Strength Hypertrophy Upper Lower": require("../../assets/images/plan-covers/Titan.jpg"),
  "5 Day Push/Pull/Legs Cycle": require("../../assets/images/plan-covers/Overdrive.jpg"),
  "6 Day PPL Powerbuilding": require("../../assets/images/plan-covers/Full Throttle.jpg"),
  "Jim Wendler 5/3/1": require("../../assets/images/plan-covers/Maximus.jpg"),
  "8 Week Fat Loss for Beginners": require("../../assets/images/plan-covers/Lean Kickstart.jpg"),
  "12 Week Fat Destroyer": require("../../assets/images/plan-covers/Meltdown.jpg"),
  "Fat Loss Inferno (5 Day)": require("../../assets/images/plan-covers/Inferno.jpg"),
  "Whole Body Conditioning (Women)": require("../../assets/images/plan-covers/Total Tone.jpg"),
  "8 Week Muscle Building 40+": require("../../assets/images/plan-covers/Prime Build.jpg"),
  "12 Week PPL for Women": require("../../assets/images/plan-covers/Sculpt & Strong.jpg"),
  "10 Week Lean & Strong Women 40+": require("../../assets/images/plan-covers/Ageless Strong.jpg"),
};

export function planCoverSource(planName: string): ImageSource | null {
  return PLAN_COVER_MANIFEST[planName] ?? null;
}
