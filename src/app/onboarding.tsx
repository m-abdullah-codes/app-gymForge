import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { PlanBuildingLoader } from "@/components/onboarding/PlanBuildingLoader";
import { PlanReadyReveal } from "@/components/onboarding/PlanReadyReveal";
import { AppText } from "@/components/ui/AppText";
import { Bar, Button, Card, Chip, Divider, Screen } from "@/components/ui/primitives";
import { colors, radius, space } from "@/theme";
import { useStore, type OnboardingAnswers } from "@/store";
import { GOAL_LABELS, pickPlan, type Goal, type Level, type Split } from "@/engines/plan-picker";
import { displayPlanName, planByName, planDurationWeeks, planSubtitle, EXERCISE_LIBRARY } from "@/engines/catalog";
import { mealEngine } from "@/engines/meal";
import { mealProfileFrom } from "@/store";
import { getCalibrationLifts, knownLiftToE1RM } from "@/engines/wre";
import type { KnownLiftEntry } from "@/store/types";

/* ---------------------------------------------------------------- steps -- */

type Draft = Partial<OnboardingAnswers> & { targetMode?: "maintain" | "target"; heightUnit?: "ft" | "cm" };

const HEIGHT_CM_MIN = 120;
const HEIGHT_CM_MAX = 220;

function clampHeightCm(cm: number) {
  return Math.min(HEIGHT_CM_MAX, Math.max(HEIGHT_CM_MIN, Math.round(cm)));
}

function cmToFtIn(cm: number) {
  const totalIn = Math.round(cm / 2.54);
  return { ft: Math.floor(totalIn / 12), in: totalIn % 12 };
}

function ftInToCm(ft: number, inches: number) {
  return clampHeightCm(ft * 30.48 + inches * 2.54);
}

const HEIGHT_IN_MIN = Math.round(HEIGHT_CM_MIN / 2.54);
const HEIGHT_IN_MAX = Math.round(HEIGHT_CM_MAX / 2.54);

function cmFromTotalInches(totalIn: number) {
  return clampHeightCm(totalIn * 2.54);
}

function adjustHeightInches(cm: number, deltaIn: number) {
  const next = Math.round(cm / 2.54) + deltaIn;
  return cmFromTotalInches(Math.min(HEIGHT_IN_MAX, Math.max(HEIGHT_IN_MIN, next)));
}

interface StepDef {
  key: string;
  section: string;
  title: string;
  subtitle?: string;
  skip?: (d: Draft) => boolean;
  valid: (d: Draft) => boolean;
  /** Single-choice steps advance on tap — no Next button. */
  advanceOnSelect?: boolean;
  render: (d: Draft, set: (patch: Draft) => void, advance: () => void) => React.ReactNode;
}

function OptionList<T extends string | number>({
  options,
  value,
  onSelect,
  onAdvance,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T | undefined;
  onSelect: (v: T) => void;
  onAdvance?: () => void;
}) {
  return (
    <View style={{ gap: space(2.5) }}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => {
              onSelect(o.value);
              onAdvance?.();
            }}
            style={[styles.opt, active && styles.optActive]}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="bodyMedium" tone={active ? "onAccent" : "ink"}>
                {o.label}
              </AppText>
              {o.hint ? (
                <AppText variant="caption" tone={active ? "onAccent" : "ink3"} style={active && { opacity: 0.8 }}>
                  {o.hint}
                </AppText>
              ) : null}
            </View>
            <View style={[styles.radio, active && styles.radioActive]}>
              {active && <View style={styles.radioDot} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Dial({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  quick = [],
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit: string;
  quick?: number[];
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  // Commit the displayed default so the step is valid without touching the dial.
  useEffect(() => {
    onChange(clamp(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={{ alignItems: "center", gap: space(5) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space(6) }}>
        <Pressable style={styles.dialBtn} onPress={() => onChange(clamp(value - step))}>
          <AppText variant="title">−</AppText>
        </Pressable>
        <View style={{ alignItems: "center", minWidth: 120 }}>
          <AppText style={{ fontSize: 56, lineHeight: 62, fontWeight: "700", letterSpacing: -1.5, color: colors.ink }}>
            {value}
          </AppText>
          <AppText variant="caption" tone="ink3">
            {unit}
          </AppText>
        </View>
        <Pressable style={styles.dialBtn} onPress={() => onChange(clamp(value + step))}>
          <AppText variant="title">+</AppText>
        </Pressable>
      </View>
      {quick.length > 0 && (
        <View style={{ flexDirection: "row", gap: space(2) }}>
          {quick.map((q) => (
            <Chip key={q} label={`${q > 0 ? "+" : ""}${q}`} onPress={() => onChange(clamp(value + q))} />
          ))}
        </View>
      )}
    </View>
  );
}

function HeightStepper({
  label,
  value,
  onDecrease,
  onIncrease,
  disabledDecrease,
  disabledIncrease,
}: {
  label: string;
  value: number;
  onDecrease: () => void;
  onIncrease: () => void;
  disabledDecrease?: boolean;
  disabledIncrease?: boolean;
}) {
  return (
    <View style={styles.heightStepper}>
      <AppText variant="caption" tone="ink3">
        {label}
      </AppText>
      <View style={styles.heightStepperRow}>
        <Pressable
          style={[styles.heightStepBtn, disabledDecrease && styles.heightStepBtnDisabled]}
          onPress={onDecrease}
          disabled={disabledDecrease}
        >
          <AppText variant="title" tone={disabledDecrease ? "ink3" : "ink"}>
            −
          </AppText>
        </Pressable>
        <AppText style={styles.heightStepValue}>{value}</AppText>
        <Pressable
          style={[styles.heightStepBtn, disabledIncrease && styles.heightStepBtnDisabled]}
          onPress={onIncrease}
          disabled={disabledIncrease}
        >
          <AppText variant="title" tone={disabledIncrease ? "ink3" : "ink"}>
            +
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

function HeightStep({ d, set }: { d: Draft; set: (patch: Draft) => void }) {
  const unit = d.heightUnit ?? "ft";
  const defaultCm = d.gender === "female" ? 160 : 173;
  const cm = clampHeightCm(d.heightCm ?? defaultCm);
  const { ft, in: inches } = cmToFtIn(cm);
  const totalIn = Math.round(cm / 2.54);

  useEffect(() => {
    if (d.heightCm == null) set({ heightCm: defaultCm });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ gap: space(5) }}>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: space(2) }}>
        <Chip label="ft / in" active={unit === "ft"} onPress={() => set({ heightUnit: "ft" })} />
        <Chip label="cm" active={unit === "cm"} onPress={() => set({ heightUnit: "cm" })} />
      </View>
      {unit === "cm" ? (
        <Dial
          value={cm}
          onChange={(v) => set({ heightCm: v })}
          min={HEIGHT_CM_MIN}
          max={HEIGHT_CM_MAX}
          unit="cm"
          quick={[-5, +5]}
        />
      ) : (
        <View style={{ alignItems: "center", gap: space(6) }}>
          <View style={{ alignItems: "center", gap: space(1) }}>
            <AppText style={styles.heightHero}>
              {ft} ft {inches} in
            </AppText>
            <AppText variant="caption" tone="ink3">
              {cm} cm
            </AppText>
          </View>
          <View style={styles.heightStepperGrid}>
            <HeightStepper
              label="Feet"
              value={ft}
              disabledDecrease={totalIn - 12 < HEIGHT_IN_MIN}
              disabledIncrease={totalIn + 12 > HEIGHT_IN_MAX}
              onDecrease={() => set({ heightCm: ftInToCm(ft - 1, inches) })}
              onIncrease={() => set({ heightCm: ftInToCm(ft + 1, inches) })}
            />
            <HeightStepper
              label="Inches"
              value={inches}
              disabledDecrease={totalIn <= HEIGHT_IN_MIN}
              disabledIncrease={totalIn >= HEIGHT_IN_MAX}
              onDecrease={() => set({ heightCm: adjustHeightInches(cm, -1) })}
              onIncrease={() => set({ heightCm: adjustHeightInches(cm, 1) })}
            />
          </View>
          <View style={{ flexDirection: "row", gap: space(2) }}>
            <Chip label="−2 in" onPress={() => set({ heightCm: adjustHeightInches(cm, -2) })} />
            <Chip label="+2 in" onPress={() => set({ heightCm: adjustHeightInches(cm, 2) })} />
          </View>
        </View>
      )}
    </View>
  );
}

const EXCLUSIONS = ["beef", "mutton", "chicken", "fish", "egg", "dairy"] as const;

const STEPS: StepDef[] = [
  {
    key: "name",
    section: "You",
    title: "What should we call you?",
    valid: (d) => (d.name ?? "").trim().length > 0,
    render: (d, set) => (
      <TextInput
        style={styles.input}
        placeholder="Your name"
        placeholderTextColor={colors.ink3}
        value={d.name ?? ""}
        onChangeText={(t) => set({ name: t })}
        autoFocus
        returnKeyType="done"
      />
    ),
  },
  {
    key: "gender",
    section: "You",
    title: "What's your gender?",
    subtitle: "Plans and starting weights differ by body.",
    advanceOnSelect: true,
    valid: (d) => !!d.gender,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "male", label: "Male" },
          { value: "female", label: "Female" },
        ]}
        value={d.gender}
        onSelect={(v) => set({ gender: v as any })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "age",
    section: "You",
    title: "How old are you?",
    valid: (d) => (d.age ?? 0) >= 13,
    render: (d, set) => <Dial value={d.age ?? 28} onChange={(v) => set({ age: v })} min={13} max={90} unit="years" quick={[-5, +5]} />,
  },
  {
    key: "adultProgram",
    section: "You",
    title: "Want a program designed specifically for 40+?",
    subtitle: "Built around joint-friendly volume and recovery.",
    skip: (d) => (d.age ?? 0) < 40,
    advanceOnSelect: true,
    valid: (d) => d.adultProgram !== undefined,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "yes", label: "Yes — give me a 40+ program" },
          { value: "no", label: "No — treat me as standard" },
        ]}
        value={d.adultProgram === undefined ? undefined : d.adultProgram ? "yes" : "no"}
        onSelect={(v) => set({ adultProgram: v === "yes" })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "goal",
    section: "Training",
    title: "What's your main goal?",
    advanceOnSelect: true,
    valid: (d) => !!d.goal,
    render: (d, set, advance) => (
      <OptionList
        options={(Object.keys(GOAL_LABELS) as Goal[]).map((g) => ({ value: g, label: GOAL_LABELS[g] }))}
        value={d.goal}
        onSelect={(v) => set({ goal: v as Goal })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "days",
    section: "Training",
    title: "How many days a week will you train?",
    subtitle: "Be honest — consistency beats ambition.",
    advanceOnSelect: true,
    valid: (d) => !!d.days,
    render: (d, set, advance) => (
      <OptionList
        options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n} days` }))}
        value={d.days}
        onSelect={(v) => set({ days: v as number })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "level",
    section: "Training",
    title: "Your training experience?",
    advanceOnSelect: true,
    valid: (d) => !!d.level,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "beginner", label: "Beginner", hint: "New, or returning after a long break" },
          { value: "intermediate", label: "Intermediate", hint: "6+ months of consistent lifting" },
          { value: "advanced", label: "Advanced", hint: "Years under the bar" },
        ]}
        value={d.level}
        onSelect={(v) => set({ level: v as Level })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "split",
    section: "Training",
    title: "Preferred training split?",
    advanceOnSelect: true,
    valid: (d) => !!d.split,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "Full Body", label: "Full Body" },
          { value: "Upper/Lower", label: "Upper / Lower" },
          { value: "Push/Pull/Legs", label: "Push / Pull / Legs" },
          { value: "No preference", label: "No preference", hint: "We'll pick what fits best" },
        ]}
        value={d.split}
        onSelect={(v) => set({ split: v as Split })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "cardio",
    section: "Training",
    title: "Add cardio sessions?",
    subtitle: "Optional add-on to your plan.",
    advanceOnSelect: true,
    valid: (d) => !!d.cardio,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "none", label: "No cardio" },
          { value: "2x", label: "2× per week" },
          { value: "3x", label: "3× per week" },
        ]}
        value={d.cardio}
        onSelect={(v) => set({ cardio: v as any })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "stretch",
    section: "Training",
    title: "Add a stretching / mobility routine?",
    advanceOnSelect: true,
    valid: (d) => d.stretch !== undefined,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "yes", label: "Yes, add mobility work" },
          { value: "no", label: "No thanks" },
        ]}
        value={d.stretch === undefined ? undefined : d.stretch ? "yes" : "no"}
        onSelect={(v) => set({ stretch: v === "yes" })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "weight",
    section: "Body",
    title: "Your current weight?",
    subtitle: "Sets starting loads and calorie targets.",
    valid: (d) => (d.weightKg ?? 0) >= 30,
    render: (d, set) => (
      <Dial value={d.weightKg ?? (d.gender === "female" ? 62 : 78)} onChange={(v) => set({ weightKg: v })} min={30} max={250} unit="kg" quick={[-5, +5]} />
    ),
  },
  {
    key: "height",
    section: "Body",
    title: "Your height?",
    valid: (d) => (d.heightCm ?? 0) >= HEIGHT_CM_MIN,
    render: (d, set) => <HeightStep d={d} set={set} />,
  },
  {
    key: "target",
    section: "Body",
    title: "Do you have a target weight?",
    valid: (d) => d.targetMode !== undefined && (d.targetMode === "maintain" || (d.targetWeightKg ?? 0) >= 30),
    render: (d, set, advance) => (
      <View style={{ gap: space(5) }}>
        <OptionList
          options={[
            { value: "maintain", label: "No — just train well" },
            { value: "target", label: "Yes — set a target" },
          ]}
          value={d.targetMode}
          onSelect={(v) => {
            set({ targetMode: v as any, targetWeightKg: v === "maintain" ? null : d.targetWeightKg ?? d.weightKg ?? 75 });
            if (v === "maintain") advance();
          }}
        />
        {d.targetMode === "target" && (
          <Dial value={d.targetWeightKg ?? d.weightKg ?? 75} onChange={(v) => set({ targetWeightKg: v })} min={30} max={250} unit="kg target" quick={[-5, +5]} />
        )}
      </View>
    ),
  },
  {
    key: "activity",
    section: "Food",
    title: "Outside the gym, how active is your day?",
    subtitle: "Daily life dominates calorie burn — not the gym hour.",
    advanceOnSelect: true,
    valid: (d) => !!d.activity,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "sedentary", label: "Mostly sitting", hint: "Desk job, driving" },
          { value: "light", label: "On my feet a fair bit", hint: "Teaching, retail" },
          { value: "active", label: "Physically active", hint: "Labour, sports coaching" },
        ]}
        value={d.activity}
        onSelect={(v) => set({ activity: v as any })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "meals",
    section: "Food",
    title: "How do you like to eat your day?",
    advanceOnSelect: true,
    valid: (d) => !!d.mealsPerDay,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "3", label: "3 meals" },
          { value: "3+1", label: "3 meals + a snack" },
          { value: "3+2", label: "3 meals + 2 snacks" },
          { value: "2", label: "2 meals", hint: "Intermittent-fasting style" },
          { value: "ramadan", label: "Ramadan schedule", hint: "Suhoor · Iftar · Dinner" },
        ]}
        value={d.mealsPerDay}
        onSelect={(v) => set({ mealsPerDay: v as any })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "exclusions",
    section: "Food",
    title: "Anything you don't eat?",
    subtitle: "Select all that apply.",
    valid: (d) => d.dietExclusions !== undefined,
    render: (d, set) => {
      const sel = d.dietExclusions ?? [];
      const toggle = (x: string) =>
        set({ dietExclusions: sel.includes(x) ? sel.filter((s) => s !== x) : [...sel, x] });
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2.5) }}>
          <Chip label="I eat everything" active={sel.length === 0} onPress={() => set({ dietExclusions: [] })} style={{ paddingVertical: space(2.5) }} />
          {EXCLUSIONS.map((x) => (
            <Chip key={x} label={x[0].toUpperCase() + x.slice(1)} active={sel.includes(x)} onPress={() => toggle(x)} style={{ paddingVertical: space(2.5) }} />
          ))}
        </View>
      );
    },
  },
  {
    key: "chai",
    section: "Food",
    title: "Do you drink chai?",
    subtitle: "We budget it honestly — untracked tea is a silent diet-killer.",
    advanceOnSelect: true,
    valid: (d) => d.chai !== undefined,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "yes", label: "Yes, daily" },
          { value: "no", label: "No" },
        ]}
        value={d.chai === undefined ? undefined : d.chai ? "yes" : "no"}
        onSelect={(v) => set({ chai: v === "yes" })}
        onAdvance={advance}
      />
    ),
  },
  {
    key: "pace",
    section: "Food",
    title: "How fast do you want results?",
    advanceOnSelect: true,
    valid: (d) => !!d.pace,
    render: (d, set, advance) => (
      <OptionList
        options={[
          { value: "relaxed", label: "Relaxed", hint: "Gentle change, easiest to stick to" },
          { value: "standard", label: "Standard", hint: "The recommended pace" },
          { value: "aggressive", label: "Aggressive", hint: "Faster, needs more discipline" },
        ]}
        value={d.pace}
        onSelect={(v) => set({ pace: v as any })}
        onAdvance={advance}
      />
    ),
  },
];

/* ---------------------------------------------------------------- screen -- */

type Phase = "steps" | "loading" | "calibration" | "plan";

type CalField = { weight: string; reps: string; rir: string; skipped: boolean };

function buildKnownLifts(
  lifts: { slug: string }[],
  fields: Record<string, CalField>,
  unit: "kg" | "lb",
): KnownLiftEntry[] {
  const out: KnownLiftEntry[] = [];
  for (const lift of lifts) {
    const f = fields[lift.slug];
    if (!f || f.skipped) continue;
    const weight = parseFloat(f.weight);
    const reps = parseInt(f.reps, 10);
    if (!(weight > 0) || !(reps >= 1)) continue;
    const entry: KnownLiftEntry = { slug: lift.slug, weight, unit, reps };
    if (f.rir.trim()) {
      const rir = parseInt(f.rir, 10);
      if (rir >= 0 && rir <= 4) entry.rir = rir;
    }
    const check = knownLiftToE1RM(entry);
    if (check.ok) out.push(entry);
  }
  return out;
}

export default function Onboarding() {
  const completeOnboarding = useStore((s) => s.completeOnboarding);
  const [draft, setDraft] = useState<Draft>({ dietExclusions: [] });
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("steps");
  const [seedDemo, setSeedDemo] = useState(true);
  const [calFields, setCalFields] = useState<Record<string, CalField>>({});

  const steps = useMemo(() => STEPS.filter((s) => !(s.skip && s.skip(draft))), [draft]);
  const step = steps[Math.min(idx, steps.length - 1)];
  const patch = (p: Draft) => setDraft((d) => ({ ...d, ...p }));

  const advance = useCallback(() => {
    setIdx((i) => {
      if (i >= steps.length - 1) {
        setPhase("loading");
        return i;
      }
      return i + 1;
    });
  }, [steps.length]);

  const showNext = !step.advanceOnSelect && (step.key !== "target" || draft.targetMode === "target");

  const finalAnswers = useMemo<OnboardingAnswers | null>(() => {
    if (phase === "steps") return null;
    return {
      name: (draft.name ?? "").trim(),
      gender: draft.gender!,
      age: draft.age!,
      adultProgram: draft.adultProgram ?? false,
      goal: draft.goal!,
      days: draft.days!,
      level: draft.level!,
      split: draft.split!,
      cardio: draft.cardio!,
      stretch: draft.stretch!,
      weightKg: draft.weightKg!,
      heightCm: draft.heightCm!,
      targetWeightKg: draft.targetMode === "target" ? draft.targetWeightKg ?? null : null,
      activity: draft.activity!,
      mealsPerDay: draft.mealsPerDay!,
      dietExclusions: draft.dietExclusions ?? [],
      chai: draft.chai!,
      pace: draft.pace!,
      knownLifts: draft.knownLifts,
    };
  }, [phase, draft]);

  const result = useMemo(() => {
    if (!finalAnswers) return null;
    const pick = pickPlan({
      gender: finalAnswers.gender,
      goal: finalAnswers.goal,
      days: finalAnswers.days,
      level: finalAnswers.level,
      split: finalAnswers.split,
      adult: finalAnswers.adultProgram,
    });
    const targets = mealEngine.computeTargets(mealProfileFrom(finalAnswers));
    return { pick, targets };
  }, [finalAnswers]);

  const handlePlanReady = useCallback(() => setPhase("plan"), []);

  const finishOnboarding = useCallback(
    (knownLifts?: KnownLiftEntry[]) => {
      if (!finalAnswers) return;
      completeOnboarding({ ...finalAnswers, knownLifts: knownLifts ?? finalAnswers.knownLifts }, seedDemo);
      router.replace("/(tabs)/workouts");
    },
    [completeOnboarding, finalAnswers, seedDemo],
  );

  const calibrationLifts = useMemo(() => {
    if (!result) return [];
    const plan = planByName(result.pick.plan.name);
    return getCalibrationLifts(plan as any, EXERCISE_LIBRARY);
  }, [result]);

  if (phase === "loading" && finalAnswers) {
    return (
      <Screen scroll={false}>
        <PlanBuildingLoader onComplete={handlePlanReady} />
      </Screen>
    );
  }

  if (phase === "calibration" && result && finalAnswers) {
    const unit: "kg" | "lb" = "kg";
    const patchCal = (slug: string, patch: Partial<CalField>) =>
      setCalFields((prev) => {
        const current = prev[slug] ?? { weight: "", reps: "", rir: "", skipped: false };
        return { ...prev, [slug]: { ...current, ...patch } };
      });

    return (
      <Screen>
        <Animated.View entering={FadeInDown.duration(300)} style={{ marginTop: space(8) }}>
          <AppText variant="micro" tone="accent" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
            Optional
          </AppText>
          <AppText variant="title" style={{ marginBottom: space(2) }}>
            Know any recent lifts?
          </AppText>
          <AppText variant="body" tone="ink2" style={{ marginBottom: space(7) }}>
            A recent hard set (10 reps or fewer, not a max test) helps us start you at the right weight.
          </AppText>

          <View style={{ marginBottom: space(6) }}>
            {calibrationLifts.map((lift, i) => {
              const f = calFields[lift.slug] ?? { weight: "", reps: "", rir: "", skipped: false };
              const entry =
                f.skipped || !f.weight || !f.reps
                  ? null
                  : knownLiftToE1RM({
                      slug: lift.slug,
                      weight: parseFloat(f.weight),
                      unit,
                      reps: parseInt(f.reps, 10),
                      rir: f.rir.trim() ? parseInt(f.rir, 10) : undefined,
                    });
              const err = entry && !entry.ok ? entry.reason : null;

              return (
                <View key={lift.slug}>
                  {i > 0 && <Divider />}
                  <View style={{ paddingVertical: space(3.5) }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <AppText variant="bodyMedium" tone={f.skipped ? "ink3" : "ink"}>
                        {lift.name}
                      </AppText>
                      <Pressable
                        hitSlop={8}
                        onPress={() => patchCal(lift.slug, { skipped: !f.skipped, weight: "", reps: "", rir: "" })}
                      >
                        <AppText variant="captionMedium" tone={f.skipped ? "accent" : "ink3"}>
                          {f.skipped ? "Add" : "Skip"}
                        </AppText>
                      </Pressable>
                    </View>
                    {!f.skipped && (
                      <View style={{ marginTop: space(3) }}>
                        <View style={{ flexDirection: "row", gap: space(2.5) }}>
                          <TextInput
                            style={[styles.calInput, { flex: 1 }]}
                            placeholder={`Weight (${unit})`}
                            placeholderTextColor={colors.ink3}
                            keyboardType="decimal-pad"
                            value={f.weight}
                            onChangeText={(t) => patchCal(lift.slug, { weight: t })}
                          />
                          <TextInput
                            style={[styles.calInput, { flex: 1 }]}
                            placeholder="Reps"
                            placeholderTextColor={colors.ink3}
                            keyboardType="number-pad"
                            value={f.reps}
                            onChangeText={(t) => patchCal(lift.slug, { reps: t })}
                          />
                          <TextInput
                            style={[styles.calInput, { width: 56 }]}
                            placeholder="RIR"
                            placeholderTextColor={colors.ink3}
                            keyboardType="number-pad"
                            value={f.rir}
                            onChangeText={(t) => patchCal(lift.slug, { rir: t })}
                          />
                        </View>
                        {err ? (
                          <AppText variant="caption" tone="accent" style={{ marginTop: space(1.5) }}>
                            {err}
                          </AppText>
                        ) : null}
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          <Button
            label="Continue"
            kind="accent"
            onPress={() => {
              const knownLifts = buildKnownLifts(calibrationLifts, calFields, unit);
              setDraft((d) => ({ ...d, knownLifts }));
              finishOnboarding(knownLifts);
            }}
          />
          <Button label="Skip all" kind="ghost" size="md" style={{ marginTop: space(2) }} onPress={() => finishOnboarding()} />
        </Animated.View>
      </Screen>
    );
  }

  if (phase === "plan" && result && finalAnswers) {
    const plan = planByName(result.pick.plan.name);
    const macros = [
      [`${result.targets.protein_g}g`, "Protein"],
      [`${result.targets.carbs_g}g`, "Carbs"],
      [`${result.targets.fat_g}g`, "Fat"],
      [`${result.targets.fiber_g}g`, "Fiber"],
    ];
    return (
      <Screen>
        <PlanReadyReveal
          planName={displayPlanName(plan.plan)}
          subtitle={planSubtitle(plan.plan)}
          chips={[`${plan.daysPerWeek} days/week`, plan.split, `${planDurationWeeks(plan)} weeks`]}
        >
        <Animated.View entering={FadeInDown.duration(400)} style={{ marginTop: space(9) }}>
          <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
            Why this plan
          </AppText>
          <AppText variant="body" tone="ink2">
            {result.pick.rationale}
          </AppText>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(400).delay(160)} style={{ marginTop: space(8) }}>
          <Card flat style={{ paddingVertical: space(6) }}>
            <View style={{ alignItems: "center", marginBottom: space(5) }}>
              <AppText variant="display" style={{ fontSize: 44, lineHeight: 50 }}>
                {result.targets.kcal}
              </AppText>
              <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginTop: space(1) }}>
                Daily calories
              </AppText>
            </View>
            <View style={{ flexDirection: "row" }}>
              {macros.map(([v, l], i) => (
                <View key={l} style={[{ flex: 1, alignItems: "center" }, i > 0 && styles.macroDivider]}>
                  <AppText variant="heading">{v}</AppText>
                  <AppText variant="micro" tone="ink3" style={{ marginTop: 2 }}>
                    {l.toUpperCase()}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(400).delay(220)} style={{ marginTop: space(9) }}>
          <Button label="Let's train" kind="accent" onPress={() => setPhase("calibration")} />
          <Button label="Adjust answers" kind="ghost" size="md" style={{ marginTop: space(2) }} onPress={() => setPhase("steps")} />

          <Pressable onPress={() => setSeedDemo(!seedDemo)} style={styles.seedRow}>
            <View style={[styles.toggle, seedDemo && { backgroundColor: colors.ink }]}>
              <View style={[styles.knob, seedDemo && { alignSelf: "flex-end" }]} />
            </View>
            <AppText variant="caption" tone="ink3">
              Preload 4 weeks of sample history
            </AppText>
          </Pressable>
        </Animated.View>
        </PlanReadyReveal>
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <View style={{ marginTop: space(4), marginBottom: space(6) }}>
        <Bar progress={(idx + 1) / (steps.length + 1)} color={colors.accent} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: space(3) }}>
          <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase" }}>
            {step.section}
          </AppText>
          <AppText variant="micro" tone="ink3">
            {idx + 1} / {steps.length}
          </AppText>
        </View>
      </View>

      <Animated.View key={step.key} entering={FadeInDown.duration(240)} exiting={FadeOut.duration(120)} style={{ flex: 1 }}>
        <AppText variant="title" style={{ marginBottom: step.subtitle ? space(1.5) : space(6) }}>
          {step.title}
        </AppText>
        {step.subtitle ? (
          <AppText variant="body" tone="ink2" style={{ marginBottom: space(6) }}>
            {step.subtitle}
          </AppText>
        ) : null}
        {step.render(draft, patch, advance)}
      </Animated.View>

      <View style={{ flexDirection: "row", gap: space(3), paddingBottom: space(8) }}>
        <Button
          label="Back"
          kind="outline"
          style={{ flex: 1 }}
          onPress={() => (idx === 0 ? router.back() : setIdx(idx - 1))}
        />
        {showNext ? (
          <Button
            label={idx === steps.length - 1 ? "See my plan" : "Next"}
            kind="primary"
            disabled={!step.valid(draft)}
            style={{ flex: 2 }}
            onPress={() => (idx === steps.length - 1 ? setPhase("loading") : setIdx(idx + 1))}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  opt: {
    flexDirection: "row",
    alignItems: "center",
    padding: space(4),
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    gap: space(3),
  },
  optActive: { backgroundColor: colors.ink },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: { borderColor: colors.onAccent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.onAccent },
  input: {
    fontSize: 24,
    fontWeight: "600",
    color: colors.ink,
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
    paddingVertical: space(3),
  },
  dialBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  heightHero: {
    fontSize: 56,
    lineHeight: 62,
    fontWeight: "700",
    letterSpacing: -1.5,
    color: colors.ink,
  },
  heightStepperGrid: {
    flexDirection: "row",
    gap: space(4),
    width: "100%",
  },
  heightStepper: {
    flex: 1,
    alignItems: "center",
    gap: space(2),
    paddingVertical: space(3),
    paddingHorizontal: space(2),
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  heightStepperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(2),
  },
  heightStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  heightStepBtnDisabled: {
    opacity: 0.35,
  },
  heightStepValue: {
    minWidth: 36,
    textAlign: "center",
    fontSize: 28,
    lineHeight: 32,
    fontWeight: "700",
    color: colors.ink,
  },
  macroDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.line,
  },
  seedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space(2.5),
    marginTop: space(6),
  },
  toggle: {
    width: 36,
    height: 21,
    borderRadius: 11,
    backgroundColor: colors.surfaceAlt,
    padding: 2.5,
    justifyContent: "center",
  },
  knob: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.bg, alignSelf: "flex-start" },
  calInput: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.ink,
    borderBottomWidth: 1,
    borderBottomColor: colors.lineStrong,
    paddingVertical: space(2),
  },
});
