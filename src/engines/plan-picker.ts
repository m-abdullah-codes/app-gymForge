/**
 * Plan-picking algorithm — ported from temp-weight-rep-engine/workout-quiz.html.
 * Same scoring logic; metadata keyed to the enriched plan names so the picked
 * plan can be looked up directly in plans.enriched.v2.json.
 */

export type Goal = "muscle" | "lean" | "stronger" | "reduce" | "fitness" | "powerlifting";
export type Level = "beginner" | "intermediate" | "advanced";
export type Split = "Full Body" | "Upper/Lower" | "Push/Pull/Legs" | "No preference";
export type Gender = "male" | "female";

export interface PlanMeta {
  name: string; // exact `plan` field in plans.enriched.v2.json
  goals: Goal[];
  days: number[];
  levels: Level[];
  splits: string[];
  gender: "any" | "female";
  cardio: boolean; // plan already includes cardio
  rank: number;
  adult: boolean; // 40+ specific program
}

export const PLAN_META: PlanMeta[] = [
  { name: "M&S Full Body Workout Routine", goals: ["muscle", "fitness", "stronger"], days: [2, 3], levels: ["beginner", "intermediate"], splits: ["Full Body"], gender: "any", cardio: false, rank: 2, adult: false },
  { name: "Jason Blaha ICF 5x5 (Novice)", goals: ["stronger", "muscle", "powerlifting"], days: [2, 3], levels: ["beginner"], splits: ["Full Body"], gender: "any", cardio: false, rank: 3, adult: false },
  { name: "Bill Starr 5x5 (Intermediate)", goals: ["stronger", "muscle", "powerlifting"], days: [3], levels: ["intermediate", "advanced"], splits: ["Full Body"], gender: "any", cardio: false, rank: 4, adult: false },
  { name: "PHUL — Power Hypertrophy Upper Lower", goals: ["muscle", "stronger"], days: [4], levels: ["intermediate"], splits: ["Upper/Lower"], gender: "any", cardio: false, rank: 1, adult: false },
  { name: "SHUL — Strength Hypertrophy Upper Lower", goals: ["muscle", "stronger"], days: [4], levels: ["advanced"], splits: ["Upper/Lower"], gender: "any", cardio: false, rank: 6, adult: false },
  { name: "3 Day PPL for Beginners", goals: ["muscle", "fitness"], days: [3], levels: ["beginner"], splits: ["Push/Pull/Legs"], gender: "any", cardio: false, rank: 5, adult: false },
  { name: "5 Day Push/Pull/Legs Cycle", goals: ["muscle"], days: [5], levels: ["intermediate"], splits: ["Push/Pull/Legs"], gender: "any", cardio: false, rank: 7, adult: false },
  { name: "6 Day PPL Powerbuilding", goals: ["muscle", "stronger"], days: [6], levels: ["intermediate", "advanced"], splits: ["Push/Pull/Legs"], gender: "any", cardio: false, rank: 8, adult: false },
  { name: "Jim Wendler 5/3/1", goals: ["powerlifting", "stronger"], days: [3, 4], levels: ["intermediate", "advanced"], splits: ["5/3/1", "Upper/Lower", "Full Body"], gender: "any", cardio: false, rank: 9, adult: false },
  { name: "8 Week Fat Loss for Beginners", goals: ["lean", "reduce", "fitness"], days: [2, 3, 4], levels: ["beginner"], splits: ["Upper/Lower"], gender: "any", cardio: true, rank: 10, adult: false },
  { name: "12 Week Fat Destroyer", goals: ["lean", "reduce"], days: [4, 5], levels: ["intermediate"], splits: ["Upper/Lower", "Push/Pull/Legs"], gender: "any", cardio: true, rank: 11, adult: false },
  { name: "Fat Loss Inferno (5 Day)", goals: ["lean", "reduce"], days: [5, 6], levels: ["intermediate", "advanced"], splits: ["Body-part"], gender: "any", cardio: true, rank: 12, adult: false },
  { name: "Whole Body Conditioning (Women)", goals: ["fitness", "lean", "reduce"], days: [3, 4], levels: ["beginner", "intermediate"], splits: ["Full Body"], gender: "female", cardio: true, rank: 13, adult: false },
  { name: "12 Week PPL for Women", goals: ["muscle", "lean", "stronger"], days: [6], levels: ["intermediate"], splits: ["Push/Pull/Legs"], gender: "female", cardio: false, rank: 14, adult: false },
  { name: "8 Week Muscle Building 40+", goals: ["muscle", "fitness", "stronger"], days: [3, 4], levels: ["beginner", "intermediate", "advanced"], splits: ["Full Body", "Upper/Lower"], gender: "any", cardio: false, rank: 20, adult: true },
  { name: "10 Week Lean & Strong Women 40+", goals: ["muscle", "lean", "fitness", "reduce", "stronger"], days: [3, 4], levels: ["beginner", "intermediate", "advanced"], splits: ["Full Body", "Upper/Lower"], gender: "female", cardio: true, rank: 21, adult: true },
];

export interface PickerInput {
  gender: Gender;
  goal: Goal;
  days: number;
  level: Level;
  split: Split;
  adult: boolean; // wants a 40+ specific program
}

export const GOAL_LABELS: Record<Goal, string> = {
  muscle: "Build muscle",
  lean: "Get lean",
  stronger: "Get stronger",
  reduce: "Reduce bodyweight",
  fitness: "Improve fitness",
  powerlifting: "Practise powerlifting",
};

/** Same scoring as the quiz. -1 = filtered out. */
export function scorePlan(p: PlanMeta, { gender, goal, days, level, split }: Omit<PickerInput, "adult">): number {
  if (!p.goals.includes(goal)) return -1;
  if (p.gender === "female" && gender !== "female") return -1;
  let s = 0;
  s += p.days.includes(days) ? 40 : Math.max(0, 20 - 5 * Math.min(...p.days.map((d) => Math.abs(days - d))));
  s += split !== "No preference" ? (p.splits.includes(split) ? 25 : 0) : 8;
  s += p.levels.includes(level) ? 20 : 0;
  if (p.gender === gender) s += 6;
  s += Math.max(0, 10 - p.rank);
  return s;
}

export interface PickResult {
  plan: PlanMeta;
  score: number;
  /** Ranked alternates (rest of the eligible pool). */
  ranked: { plan: PlanMeta; score: number }[];
  rationale: string;
}

export function pickPlan(input: PickerInput): PickResult {
  // A 40+ program request overrides the goal to the quiz's behaviour ("muscle")
  const goal = input.adult ? ("muscle" as Goal) : input.goal;
  const pool = PLAN_META.filter((p) => p.adult === input.adult);
  const scored = pool
    .map((p) => ({ plan: p, score: scorePlan(p, { ...input, goal }) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || a.plan.rank - b.plan.rank);
  const best = scored.length ? scored[0] : { plan: PLAN_META[0], score: 0 };
  return {
    plan: best.plan,
    score: best.score,
    ranked: scored,
    rationale: buildRationale(best.plan, input),
  };
}

export function buildRationale(plan: PlanMeta, input: PickerInput): string {
  const goalLabel = input.adult ? "a program built for 40+" : GOAL_LABELS[input.goal].toLowerCase();
  const parts = [
    `Matched to your goal — ${goalLabel}`,
    plan.days.includes(input.days)
      ? `fits your ${input.days} training days`
      : `closest fit to your ${input.days} training days (runs ${plan.days.join("/")})`,
    plan.levels.includes(input.level) ? `suited to ${input.level} lifters` : null,
    input.split !== "No preference" && plan.splits.includes(input.split) ? `uses your preferred ${input.split} split` : null,
    plan.gender === "female" ? "designed for women" : null,
    plan.cardio ? "cardio is built in" : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

/** Rationale for a plan the user switches to manually. */
export function fitSummary(plan: PlanMeta, input: PickerInput): string {
  const s = scorePlan(plan, { ...input, goal: input.adult ? "muscle" : input.goal });
  if (s < 0) return "Outside your quiz answers — still yours to run if it appeals.";
  return buildRationale(plan, input);
}
