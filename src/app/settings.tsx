import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Divider, Row, Screen } from "@/components/ui/primitives";
import { Dialog, Sheet } from "@/components/ui/Sheet";
import { colors, space } from "@/theme";
import { useStore, type OnboardingAnswers } from "@/store";
import { goBack } from "@/engines/nav";
import { GOAL_LABELS } from "@/engines/plan-picker";
import { planByName } from "@/engines/catalog";
// @ts-ignore plain-JS engine
import { knownLiftToE1RM } from "@/engines/wre";

type EditKey =
  | "goal" | "level" | "split" | "days" | "cardio" | "pace" | "activity"
  | "mealsPerDay" | "chai" | "gender" | "age" | "weightKg" | "heightCm" | "targetWeightKg" | "exclusions";

const ENUM_OPTIONS: Partial<Record<EditKey, { value: any; label: string }[]>> = {
  goal: Object.entries(GOAL_LABELS).map(([value, label]) => ({ value, label })),
  level: [
    { value: "beginner", label: "Beginner" },
    { value: "intermediate", label: "Intermediate" },
    { value: "advanced", label: "Advanced" },
  ],
  split: ["Full Body", "Upper/Lower", "Push/Pull/Legs", "No preference"].map((v) => ({ value: v, label: v })),
  days: [2, 3, 4, 5, 6].map((v) => ({ value: v, label: `${v} days / week` })),
  cardio: [
    { value: "none", label: "No cardio" },
    { value: "2x", label: "2× per week" },
    { value: "3x", label: "3× per week" },
  ],
  pace: [
    { value: "relaxed", label: "Relaxed" },
    { value: "standard", label: "Standard" },
    { value: "aggressive", label: "Aggressive" },
  ],
  activity: [
    { value: "sedentary", label: "Mostly sitting" },
    { value: "light", label: "On my feet a fair bit" },
    { value: "active", label: "Physically active" },
  ],
  mealsPerDay: [
    { value: "3", label: "3 meals" },
    { value: "3+1", label: "3 meals + a snack" },
    { value: "3+2", label: "3 meals + 2 snacks" },
    { value: "2", label: "2 meals (IF)" },
    { value: "ramadan", label: "Ramadan schedule" },
  ],
  chai: [
    { value: true, label: "Yes, daily" },
    { value: false, label: "No" },
  ],
  gender: [
    { value: "male", label: "Male" },
    { value: "female", label: "Female" },
  ],
};

const NUMERIC: Partial<Record<EditKey, { min: number; max: number; unit: string }>> = {
  age: { min: 13, max: 90, unit: "years" },
  weightKg: { min: 30, max: 250, unit: "kg" },
  heightCm: { min: 120, max: 220, unit: "cm" },
  targetWeightKg: { min: 30, max: 250, unit: "kg target" },
};

const EXCLUSIONS = ["beef", "mutton", "chicken", "fish", "egg", "dairy"];

function Toggle({ on, onPress }: { on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.toggle, on && { backgroundColor: colors.ink }]}>
      <View style={[styles.knob, on && { alignSelf: "flex-end" }]} />
    </Pressable>
  );
}

function SettingRow({ label, value, onPress }: { label: string; value?: string; onPress?: () => void }) {
  return (
    <Row onPress={onPress}>
      <AppText variant="bodyMedium" style={{ flex: 1 }}>
        {label}
      </AppText>
      {value ? (
        <AppText variant="body" tone="ink2">
          {value}
        </AppText>
      ) : null}
      {onPress && <Ionicons name="chevron-forward" size={16} color={colors.ink3} />}
    </Row>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: space(6) }}>
      <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
        {title}
      </AppText>
      <Card flat style={{ paddingVertical: space(1) }}>
        {children}
      </Card>
    </View>
  );
}

export default function Settings() {
  const answers = useStore((s) => s.answers);
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const updateAnswers = useStore((s) => s.updateAnswers);
  const resetDemo = useStore((s) => s.resetDemo);
  const activePlanName = useStore((s) => s.activePlanName);
  const recalibrateExercise = useStore((s) => s.recalibrateExercise);
  const [edit, setEdit] = useState<EditKey | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [rmOpen, setRmOpen] = useState(false);
  const liftOptions = useMemo(() => {
    if (!activePlanName) return [];
    const plan = planByName(activePlanName);
    const seen = new Set<string>();
    const out: { slug: string; name: string }[] = [];
    for (const day of plan.days) {
      for (const ex of day.exercises) {
        if (seen.has(ex.slug)) continue;
        seen.add(ex.slug);
        out.push({ slug: ex.slug, name: ex.name });
      }
    }
    return out;
  }, [activePlanName]);
  const [rmSlug, setRmSlug] = useState<string>("");
  const [rmWeight, setRmWeight] = useState<number>(40);
  const [rmReps, setRmReps] = useState<number>(5);
  const [rmRir, setRmRir] = useState<number>(1);

  // No answers = mid-reset or pre-onboarding; render nothing while navigation settles.
  if (!answers) return null;

  const val = (k: EditKey) => (answers as any)[k];
  const enumLabel = (k: EditKey) => ENUM_OPTIONS[k]?.find((o) => o.value === val(k))?.label ?? String(val(k));

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space(4), marginBottom: space(5) }}>
        <AppText variant="title">Settings</AppText>
        <Pressable onPress={goBack} style={{ padding: space(2) }}>
          <Ionicons name="close" size={24} color={colors.ink} />
        </Pressable>
      </View>

      <Section title="My Plan">
        <SettingRow label="Manage exercises" value="All movements" onPress={() => router.push("/all-exercises")} />
        <Divider />
        <SettingRow label="Training plans" value="View all 16" onPress={() => router.push("/plans")} />
        <Divider />
        <SettingRow label="Goal" value={enumLabel("goal")} onPress={() => setEdit("goal")} />
        <Divider />
        <SettingRow label="Experience" value={enumLabel("level")} onPress={() => setEdit("level")} />
        <Divider />
        <SettingRow label="Training split" value={enumLabel("split")} onPress={() => setEdit("split")} />
        <Divider />
        <SettingRow label="Days per week" value={String(val("days"))} onPress={() => setEdit("days")} />
        <Divider />
        <Row>
          <AppText variant="bodyMedium" style={{ flex: 1 }}>
            Warm-up sets
          </AppText>
          <Toggle on={settings.warmupSets} onPress={() => setSettings({ warmupSets: !settings.warmupSets })} />
        </Row>
      </Section>

      <Section title="RM calibration">
        <SettingRow label="Recalculate a lift max" value="From a recent hard set" onPress={() => setRmOpen(true)} />
      </Section>

      <Section title="Preferences">
        <Row>
          <AppText variant="bodyMedium" style={{ flex: 1 }}>
            Units
          </AppText>
          <View style={{ flexDirection: "row", gap: space(1) }}>
            {(["kg", "lb"] as const).map((u) => (
              <Pressable
                key={u}
                onPress={() => setSettings({ units: u })}
                style={[styles.unit, settings.units === u && { backgroundColor: colors.ink }]}
              >
                <AppText variant="captionMedium" tone={settings.units === u ? "onAccent" : "ink2"}>
                  {u}
                </AppText>
              </Pressable>
            ))}
          </View>
        </Row>
        <Divider />
        <Row>
          <AppText variant="bodyMedium" style={{ flex: 1 }}>
            Cardio add-on
          </AppText>
          <Toggle
            on={settings.cardio}
            onPress={() => {
              setSettings({ cardio: !settings.cardio });
              updateAnswers({ cardio: settings.cardio ? "none" : "2x" });
            }}
          />
        </Row>
        <Divider />
        <Row>
          <AppText variant="bodyMedium" style={{ flex: 1 }}>
            Stretching
          </AppText>
          <Toggle
            on={settings.stretching}
            onPress={() => {
              setSettings({ stretching: !settings.stretching });
              updateAnswers({ stretch: !settings.stretching });
            }}
          />
        </Row>
      </Section>

      <Section title="You">
        <SettingRow label="Gender" value={enumLabel("gender")} onPress={() => setEdit("gender")} />
        <Divider />
        <SettingRow label="Age" value={`${val("age")}`} onPress={() => setEdit("age")} />
        <Divider />
        <SettingRow label="Weight" value={`${val("weightKg")} kg`} onPress={() => setEdit("weightKg")} />
        <Divider />
        <SettingRow label="Height" value={`${val("heightCm")} cm`} onPress={() => setEdit("heightCm")} />
        <Divider />
        <SettingRow
          label="Target weight"
          value={val("targetWeightKg") ? `${val("targetWeightKg")} kg` : "None"}
          onPress={() => setEdit("targetWeightKg")}
        />
      </Section>

      <Section title="Food">
        <SettingRow label="Meal pattern" value={enumLabel("mealsPerDay")} onPress={() => setEdit("mealsPerDay")} />
        <Divider />
        <SettingRow
          label="Exclusions"
          value={answers.dietExclusions.length ? answers.dietExclusions.join(", ") : "None"}
          onPress={() => setEdit("exclusions")}
        />
        <Divider />
        <SettingRow label="Chai" value={answers.chai ? "Daily" : "No"} onPress={() => setEdit("chai")} />
        <Divider />
        <SettingRow label="Pace" value={enumLabel("pace")} onPress={() => setEdit("pace")} />
        <Divider />
        <SettingRow label="Daily activity" value={enumLabel("activity")} onPress={() => setEdit("activity")} />
      </Section>

      <Section title="Demo">
        <SettingRow label="Reset demo data" onPress={() => setResetOpen(true)} />
      </Section>

      <AppText variant="caption" tone="ink3" style={{ textAlign: "center", marginBottom: space(4) }}>
        Changes to goal, days or split affect plan recommendations and meal targets. Your current plan stays until you
        switch it.
      </AppText>

      {/* Enum / numeric / exclusions editors */}
      <Sheet visible={edit !== null} onClose={() => setEdit(null)} title="Edit" scrollable={false}>
        {edit && ENUM_OPTIONS[edit] && (
          <View style={{ paddingBottom: space(4), gap: space(2) }}>
            {ENUM_OPTIONS[edit]!.map((o) => {
              const active = val(edit) === o.value;
              return (
                <Pressable
                  key={String(o.value)}
                  onPress={() => {
                    updateAnswers({ [edit]: o.value } as any);
                    if (edit === "cardio") setSettings({ cardio: o.value !== "none" });
                    setEdit(null);
                  }}
                  style={[styles.opt, active && { backgroundColor: colors.ink }]}
                >
                  <AppText variant="bodyMedium" tone={active ? "onAccent" : "ink"}>
                    {o.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        )}
        {edit && NUMERIC[edit] && (
          <NumericEditor
            k={edit}
            answers={answers}
            onDone={(v) => {
              updateAnswers({ [edit]: v } as any);
              setEdit(null);
            }}
          />
        )}
        {edit === "exclusions" && (
          <View style={{ paddingBottom: space(4), gap: space(2) }}>
            {EXCLUSIONS.map((x) => {
              const on = answers.dietExclusions.includes(x);
              return (
                <Pressable
                  key={x}
                  onPress={() =>
                    updateAnswers({
                      dietExclusions: on
                        ? answers.dietExclusions.filter((s) => s !== x)
                        : [...answers.dietExclusions, x],
                    })
                  }
                  style={[styles.opt, on && { backgroundColor: colors.ink }]}
                >
                  <AppText variant="bodyMedium" tone={on ? "onAccent" : "ink"}>
                    {x[0].toUpperCase() + x.slice(1)}
                  </AppText>
                </Pressable>
              );
            })}
            <Button label="Done" kind="primary" size="md" style={{ marginTop: space(2) }} onPress={() => setEdit(null)} />
          </View>
        )}
      </Sheet>

      <Dialog visible={resetOpen} onClose={() => setResetOpen(false)}>
        <AppText variant="title" style={{ marginBottom: space(2) }}>
          Reset demo?
        </AppText>
        <AppText variant="body" tone="ink2" style={{ marginBottom: space(5) }}>
          Wipes everything — plan, history, streak, meals, posts — and restarts onboarding from the first question.
        </AppText>
        <Button
          label="Reset & restart onboarding"
          kind="accent"
          onPress={() => {
            setResetOpen(false);
            // Navigate home first so this screen unmounts cleanly, then wipe.
            if (router.canDismiss()) router.dismissAll();
            router.replace("/");
            setTimeout(() => resetDemo(), 150);
          }}
        />
        <Button label="Cancel" kind="ghost" size="md" style={{ marginTop: space(2) }} onPress={() => setResetOpen(false)} />
      </Dialog>

      <Sheet visible={rmOpen} onClose={() => setRmOpen(false)} title="Recalculate RM">
        <View style={{ gap: space(3), paddingBottom: space(4) }}>
          <AppText variant="caption" tone="ink2">
            Use a recent hard set (up to 10 reps). This updates the lift training profile used by progression.
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
            {liftOptions.map((lift) => {
              const active = (rmSlug || liftOptions[0]?.slug) === lift.slug;
              return (
                <Pressable
                  key={lift.slug}
                  onPress={() => setRmSlug(lift.slug)}
                  style={[styles.unit, active && { backgroundColor: colors.ink }]}
                >
                  <AppText variant="captionMedium" tone={active ? "onAccent" : "ink2"}>
                    {lift.name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <AppText variant="bodyMedium">Weight (kg)</AppText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
              <Pressable style={styles.dialBtnSm} onPress={() => setRmWeight(Math.max(5, rmWeight - 2.5))}>
                <AppText variant="body">−</AppText>
              </Pressable>
              <AppText variant="heading">{rmWeight}</AppText>
              <Pressable style={styles.dialBtnSm} onPress={() => setRmWeight(Math.min(400, rmWeight + 2.5))}>
                <AppText variant="body">+</AppText>
              </Pressable>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <AppText variant="bodyMedium">Reps</AppText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
              <Pressable style={styles.dialBtnSm} onPress={() => setRmReps(Math.max(1, rmReps - 1))}>
                <AppText variant="body">−</AppText>
              </Pressable>
              <AppText variant="heading">{rmReps}</AppText>
              <Pressable style={styles.dialBtnSm} onPress={() => setRmReps(Math.min(12, rmReps + 1))}>
                <AppText variant="body">+</AppText>
              </Pressable>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <AppText variant="bodyMedium">RIR</AppText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
              <Pressable style={styles.dialBtnSm} onPress={() => setRmRir(Math.max(0, rmRir - 1))}>
                <AppText variant="body">−</AppText>
              </Pressable>
              <AppText variant="heading">{rmRir}</AppText>
              <Pressable style={styles.dialBtnSm} onPress={() => setRmRir(Math.min(4, rmRir + 1))}>
                <AppText variant="body">+</AppText>
              </Pressable>
            </View>
          </View>
          {(() => {
            const res = knownLiftToE1RM({
              slug: rmSlug || liftOptions[0]?.slug || "lift",
              weight: rmWeight,
              unit: "kg",
              reps: rmReps,
              rir: rmRir,
            });
            if (!res.ok) {
              return (
                <AppText variant="caption" tone="accent">
                  {res.reason}
                </AppText>
              );
            }
            return (
              <AppText variant="caption" tone="ink2">
                Estimated 1RM: {res.e1rmKg.toFixed(1)} kg · Training max: {(res.e1rmKg * 0.9).toFixed(1)} kg
              </AppText>
            );
          })()}
          <Button
            label="Apply calibration"
            kind="accent"
            onPress={() => {
              const slug = rmSlug || liftOptions[0]?.slug;
              if (!slug) return;
              const ok = recalibrateExercise(slug, rmWeight, rmReps, rmRir);
              if (ok) setRmOpen(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function NumericEditor({
  k,
  answers,
  onDone,
}: {
  k: EditKey;
  answers: OnboardingAnswers;
  onDone: (v: number | null) => void;
}) {
  const cfg = NUMERIC[k]!;
  const [v, setV] = useState<number>((answers as any)[k] ?? answers.weightKg);
  return (
    <View style={{ paddingBottom: space(4), alignItems: "center", gap: space(4) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space(6) }}>
        <Pressable style={styles.dialBtn} onPress={() => setV(Math.max(cfg.min, v - 1))}>
          <AppText variant="title">−</AppText>
        </Pressable>
        <View style={{ alignItems: "center", minWidth: 100 }}>
          <AppText variant="display">{v}</AppText>
          <AppText variant="caption" tone="ink3">
            {cfg.unit}
          </AppText>
        </View>
        <Pressable style={styles.dialBtn} onPress={() => setV(Math.min(cfg.max, v + 1))}>
          <AppText variant="title">+</AppText>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: space(3) }}>
        {k === "targetWeightKg" && <Button label="No target" kind="outline" size="md" onPress={() => onDone(null)} />}
        <Button label="Save" kind="primary" size="md" onPress={() => onDone(v)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceAlt,
    padding: 3,
    justifyContent: "center",
  },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg, alignSelf: "flex-start" },
  unit: {
    paddingHorizontal: space(3.5),
    paddingVertical: space(1.5),
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
  },
  opt: {
    padding: space(3.5),
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  dialBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dialBtnSm: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
