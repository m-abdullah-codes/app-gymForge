import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/ui/AppText";
import { Button, Card } from "@/components/ui/primitives";
import { ExerciseVideoHeader } from "@/components/ExerciseVideoHeader";
import { activeSetLabel } from "@/components/workout/ExerciseRow";
import { ExerciseSwapButton, ExerciseSwapSheet } from "@/components/workout/ExerciseSwapSheet";
import { colors, radius, space } from "@/theme";
import { EXERCISE_LIBRARY } from "@/engines/catalog";
// @ts-ignore plain-JS engine primitives
import { getLoadingInstructions, lbToKg } from "@/engines/wre";
import { prescriptionForActivePlan, useStore } from "@/store";

const SET_COL = 64;
const CHECK_COL = 32;
const ROW_GAP = space(1.5);

/** 1 = too easy … 5 = too hard — matches progression engine. */
const RATING_LABELS = ["Too easy", "Easy", "Just right", "Hard", "Too hard"] as const;

/** Unit-aware bump step — keeps every stepped value a loadable plate jump. */
const WEIGHT_STEP: Record<"kg" | "lb", number> = { kg: 2.5, lb: 5 };

function fmtWeight(w: number | null): string {
  if (w === null) return "—";
  if (w === 0) return "BW";
  return String(w);
}

/** Per-side barbell caption for a set row, e.g. "21.25 kg per side (+ 20 kg bar)".
 *  Derived live from the current weightDisplay/implement so it never goes stale
 *  after a manual +/- bump — dumbbell and machine/cable/kettlebell rows render
 *  nothing here (dumbbell gets the "KG/EA" column header instead; see below). */
function loadingCaption(weightDisplay: number | null, implement: string | undefined, units: "kg" | "lb"): string | null {
  if (weightDisplay == null || !implement) return null;
  const info = getLoadingInstructions(weightDisplay, implement, units);
  return info && info.kind === "perSide" ? info.text : null;
}

function CompactStepper({
  value,
  onMinus,
  onPlus,
  done,
  narrow,
}: {
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  done: boolean;
  narrow?: boolean;
}) {
  return (
    <View style={[styles.compactStepper, narrow && styles.compactStepperNarrow]}>
      <Pressable onPress={onMinus} disabled={done} style={[styles.stepBtn, done && styles.stepBtnDone]}>
        <AppText variant="captionMedium" tone={done ? "ink3" : "ink"}>
          −
        </AppText>
      </Pressable>
      <AppText
        variant="captionMedium"
        tone={done ? "ink3" : "ink"}
        style={styles.stepValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {value}
      </AppText>
      <Pressable onPress={onPlus} disabled={done} style={[styles.stepBtn, done && styles.stepBtnDone]}>
        <AppText variant="captionMedium" tone={done ? "ink3" : "ink"}>
          +
        </AppText>
      </Pressable>
    </View>
  );
}

function SetColumns({
  label,
  weightDisplay,
  reps,
  repsText,
  loadMode,
  done,
  isWarmup,
  showWeight,
  onBump,
  onToggleDone,
}: {
  label: string;
  weightDisplay: number | null;
  reps: number | null;
  repsText: string;
  loadMode: string;
  done: boolean;
  isWarmup: boolean;
  showWeight: boolean;
  onBump: (field: "weight" | "reps", dir: 1 | -1) => void;
  onToggleDone: () => void;
}) {
  return (
    <>
      <AppText
        variant="captionMedium"
        tone={done ? "ink3" : isWarmup ? "ink2" : "ink"}
        style={styles.setLabel}
        numberOfLines={1}
      >
        {label}
      </AppText>

      {loadMode === "duration" ? (
        <AppText variant="captionMedium" tone={done ? "ink3" : "ink2"} style={styles.durationValue} numberOfLines={1}>
          {repsText}
        </AppText>
      ) : (
        <>
          {showWeight ? (
            <View style={styles.weightCol}>
              <CompactStepper
                value={fmtWeight(weightDisplay)}
                onMinus={() => onBump("weight", -1)}
                onPlus={() => onBump("weight", 1)}
                done={done}
              />
            </View>
          ) : (
            <View style={styles.weightCol} />
          )}
          <View style={styles.repsCol}>
            <CompactStepper
              value={String(reps ?? repsText ?? "—")}
              onMinus={() => onBump("reps", -1)}
              onPlus={() => onBump("reps", 1)}
              done={done}
              narrow
            />
          </View>
        </>
      )}

      <Pressable onPress={onToggleDone} style={[styles.check, done && styles.checkDone]}>
        {done && <Ionicons name="checkmark" size={16} color={colors.onAccent} />}
      </Pressable>
    </>
  );
}

export default function RecordExercise() {
  const { exIdx: exIdxParam } = useLocalSearchParams<{ exIdx: string }>();
  const exIdx = Number(exIdxParam);
  const insets = useSafeAreaInsets();

  const activeSession = useStore((s) => s.activeSession);
  const swapExercise = useStore((s) => s.swapExercise);
  const storeState = useStore();
  const updateActiveSet = useStore((s) => s.updateActiveSet);
  const addActiveSet = useStore((s) => s.addActiveSet);
  const rateExercise = useStore((s) => s.rateExercise);
  const recalibrateExercise = useStore((s) => s.recalibrateExercise);
  const units = useStore((s) => s.settings.units);
  const scrollRef = useRef<ScrollView>(null);
  const [swapOpen, setSwapOpen] = useState(false);

  const exerciseCount = activeSession?.exercises.length ?? 0;
  const valid =
    !!activeSession && Number.isFinite(exIdx) && exIdx >= 0 && exIdx < exerciseCount;
  const ex = valid ? activeSession!.exercises[exIdx] : undefined;
  const entry = ex ? EXERCISE_LIBRARY[ex.slug] : null;

  const planData = useMemo(
    () => (storeState.onboarded ? prescriptionForActivePlan(storeState) : null),
    [storeState]
  );
  const planExercise = ex
    ? planData?.day.exercises.find((e) => e.slug === (ex.planSlug ?? ex.slug))
    : undefined;

  useEffect(() => {
    if (!valid) router.replace("/record");
  }, [valid]);

  if (!valid || !ex) return null;

  const setEntries = ex.sets.map((st, idx) => ({ st, idx }));
  const warmupEntries = setEntries.filter((x) => x.st.isWarmup || x.st.isLeadIn);
  const workingEntries = setEntries.filter((x) => !x.st.isWarmup && !x.st.isLeadIn);
  // Dumbbell numbers are already per-hand — label the column so it isn't misread as a pair total.
  const weightHeaderLabel = ex.sets.some((s) => s.implement === "dumbbellPair")
    ? `${units.toUpperCase()}/EA`
    : units.toUpperCase();

  const bump = (setIdx: number, field: "weight" | "reps", dir: 1 | -1) => {
    const st = ex.sets[setIdx];
    if (!st || st.done) return;
    if (field === "reps") {
      updateActiveSet(exIdx, setIdx, { reps: Math.max(0, (st.reps ?? 0) + dir) });
      return;
    }
    // Step in the user's own unit so the displayed number always stays a
    // sensible plate jump; convert back to kg for the engine underneath.
    const step = WEIGHT_STEP[units];
    const nextDisplay = Math.max(0, Math.round(((st.weightDisplay ?? 0) + dir * step) * 100) / 100);
    const nextKg = units === "lb" ? lbToKg(nextDisplay) : nextDisplay;
    updateActiveSet(exIdx, setIdx, { weightDisplay: nextDisplay, weightKg: Math.round(nextKg * 100) / 100 });
  };

  const doneCount = ex.sets.filter((s) => s.done).length;
  const doneWorking = workingEntries.filter((x) => x.st.done).length;
  const allWorkingDone = workingEntries.length > 0 && doneWorking === workingEntries.length;
  const showRating = ex.loadMode !== "duration" && allWorkingDone;

  const goToNextExercise = () => {
    if (exIdx < exerciseCount - 1) {
      router.replace({ pathname: "/record/[exIdx]", params: { exIdx: String(exIdx + 1) } });
      return;
    }
    router.back();
  };

  const markAllWorkingDone = () => {
    for (const { idx, st } of workingEntries) {
      if (!st.done) updateActiveSet(exIdx, idx, { done: true });
    }
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  };

  const handleRating = (n: number) => {
    rateExercise(exIdx, n);
    goToNextExercise();
  };

  const applyRecalibrationFromWorkout = () => {
    const rated = ex.rating;
    if (!rated) return;
    const RATING_RIR: Record<number, number> = { 1: 4, 2: 3, 3: 2, 4: 1, 5: 0 };
    const top = [...workingEntries]
      .filter((x) => x.st.done && (x.st.weightKg ?? 0) > 0 && (x.st.reps ?? 0) > 0)
      .sort((a, b) => (b.st.weightKg ?? 0) - (a.st.weightKg ?? 0))[0];
    if (!top) return;
    recalibrateExercise(ex.slug, top.st.weightKg as number, top.st.reps as number, RATING_RIR[rated]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ExerciseVideoHeader
        slug={ex.slug}
        videoUrl={entry?.videoUrl}
        heightRatio={0.3}
        overlay={
          <View style={[styles.videoOverlay, { paddingTop: insets.top + space(2) }]}>
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1, marginTop: -space(5) }}
        contentContainerStyle={{ paddingHorizontal: space(5), paddingBottom: space(16) }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <AppText variant="title">{ex.name}</AppText>
            <AppText variant="caption" tone="ink3" style={{ marginTop: space(1) }}>
              {doneCount} of {ex.sets.length} sets logged
              {ex.restSec ? ` · ${ex.restSec}s rest` : ""}
            </AppText>
          </View>
          {planExercise && planExercise.alternates.length > 0 ? (
            <ExerciseSwapButton onPress={() => setSwapOpen(true)} />
          ) : null}
        </View>

        <ExerciseSwapSheet
          visible={swapOpen}
          onClose={() => setSwapOpen(false)}
          planExercise={planExercise ?? null}
          activeSlug={ex.slug}
          onSelect={(slug) => swapExercise(ex.planSlug ?? ex.slug, slug)}
        />

        {warmupEntries.length > 0 && (
          <Card flat style={[styles.setsCard, { marginBottom: space(3) }]}>
            <View style={styles.warmupHeader}>
              <AppText variant="micro" tone="accent" style={{ textTransform: "uppercase" }}>
                Warm-up sets
              </AppText>
              <AppText variant="micro" tone="ink3">
                Prime movement and range
              </AppText>
            </View>
            {warmupEntries.map(({ st, idx }, i) => {
              const caption = loadingCaption(st.weightDisplay, st.implement, units);
              return (
                <View key={idx}>
                  {i > 0 && <View style={styles.rowDivider} />}
                  <View style={[styles.setRow, st.done && styles.setRowDone]}>
                    <SetColumns
                      label={`W${i + 1}`}
                      weightDisplay={st.weightDisplay}
                      reps={st.reps}
                      repsText={st.repsText}
                      loadMode={ex.loadMode}
                      done={st.done}
                      isWarmup
                      showWeight={st.weightDisplay !== null}
                      onBump={(field, dir) => bump(idx, field, dir)}
                      onToggleDone={() => updateActiveSet(exIdx, idx, { done: !st.done })}
                    />
                  </View>
                  {caption && (
                    <AppText variant="micro" tone="ink3" style={styles.loadingCaption}>
                      {caption}
                    </AppText>
                  )}
                </View>
              );
            })}
          </Card>
        )}

        <Card flat style={styles.setsCard}>
          {ex.loadMode !== "duration" && (
            <View style={styles.colHeader}>
              <AppText variant="micro" tone="ink3" style={styles.setLabel}>
                SET
              </AppText>
              <AppText variant="micro" tone="ink3" style={styles.weightCol}>
                {weightHeaderLabel}
              </AppText>
              <AppText variant="micro" tone="ink3" style={styles.repsCol}>
                REPS
              </AppText>
              <View style={styles.checkCol} />
            </View>
          )}

          {workingEntries.map(({ st, idx }, setIdx) => {
            const caption = loadingCaption(st.weightDisplay, st.implement, units);
            return (
              <View key={idx}>
                {setIdx > 0 && <View style={styles.rowDivider} />}
                <View style={[styles.setRow, st.done && styles.setRowDone]}>
                  <SetColumns
                    label={activeSetLabel(st, setIdx, workingEntries.map((x) => x.st))}
                    weightDisplay={st.weightDisplay}
                    reps={st.reps}
                    repsText={st.repsText}
                    loadMode={ex.loadMode}
                    done={st.done}
                    isWarmup={false}
                    showWeight={st.weightDisplay !== null}
                    onBump={(field, dir) => bump(idx, field, dir)}
                    onToggleDone={() => updateActiveSet(exIdx, idx, { done: !st.done })}
                  />
                </View>
                {caption && (
                  <AppText variant="micro" tone="ink3" style={styles.loadingCaption}>
                    {caption}
                  </AppText>
                )}
              </View>
            );
          })}
        </Card>

        {ex.loadMode !== "duration" && (
          <View style={{ marginTop: space(2) }}>
            {!allWorkingDone && (
              <Button label="Done all sets" kind="outline" size="md" onPress={markAllWorkingDone} />
            )}
            <Pressable onPress={() => addActiveSet(exIdx)} style={styles.addSet}>
              <Ionicons name="add" size={18} color={colors.ink3} />
              <AppText variant="captionMedium" tone="ink3">
                Add set
              </AppText>
            </Pressable>
          </View>
        )}

        {showRating && (
          <View style={styles.ratingSection}>
            <View style={styles.ratingHeader}>
              <AppText variant="bodyMedium">How did it feel?</AppText>
              {ex.rating ? (
                <AppText variant="caption" tone={ex.rating === 5 ? "accent" : "ink3"}>
                  {RATING_LABELS[ex.rating - 1]}
                </AppText>
              ) : null}
            </View>
            <View style={styles.ratingRow}>
              {RATING_LABELS.map((_, i) => {
                const n = i + 1;
                const sel = ex.rating === n;
                return (
                  <Pressable
                    key={n}
                    onPress={() => handleRating(n)}
                    style={[styles.ratingDot, sel && (n === 5 ? styles.ratingDotAccent : styles.ratingDotSel)]}
                  >
                    <AppText variant="captionMedium" tone={sel ? "onAccent" : "ink2"}>
                      {n}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.ratingScale}>
              <AppText variant="micro" tone="ink3">
                1 · too easy
              </AppText>
              <AppText variant="micro" tone="ink3">
                5 · too hard
              </AppText>
            </View>
            <Button
              label="Recalibrate from this workout"
              kind="ghost"
              size="md"
              style={{ marginTop: space(3), alignSelf: "flex-start" }}
              onPress={applyRecalibrationFromWorkout}
              disabled={!ex.rating}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  videoOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: space(4),
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      android: { elevation: 3 },
    }),
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: space(4),
  },
  setsCard: {
    padding: 0,
    overflow: "hidden",
    borderRadius: radius.lg,
  },
  colHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space(4),
    paddingTop: space(3),
    paddingBottom: space(2),
    gap: ROW_GAP,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  warmupHeader: {
    paddingHorizontal: space(4),
    paddingTop: space(3),
    paddingBottom: space(2.5),
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    gap: space(0.75),
  },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space(4),
    paddingVertical: space(2.5),
    gap: ROW_GAP,
    minHeight: 48,
  },
  setRowDone: {
    backgroundColor: colors.surface,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space(4),
  },
  loadingCaption: {
    paddingHorizontal: space(4),
    paddingBottom: space(2),
    marginTop: -space(1.5),
  },
  setLabel: {
    width: SET_COL,
    flexShrink: 0,
    letterSpacing: 0.2,
  },
  weightCol: {
    flex: 1.15,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
  },
  repsCol: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
  },
  checkCol: {
    width: CHECK_COL,
    flexShrink: 0,
  },
  durationValue: {
    flex: 1,
    paddingRight: space(2),
  },
  compactStepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
  },
  compactStepperNarrow: {
    width: "100%",
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.line,
    flexShrink: 0,
  },
  stepBtnDone: {
    opacity: 0.45,
  },
  stepValue: {
    flex: 1,
    textAlign: "center",
    marginHorizontal: space(0.5),
    minWidth: 0,
  },
  check: {
    width: CHECK_COL,
    height: CHECK_COL,
    borderRadius: CHECK_COL / 2,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkDone: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  addSet: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space(1),
    paddingVertical: space(5),
  },
  ratingSection: {
    marginTop: space(2),
    paddingTop: space(5),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  ratingHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: space(3),
  },
  ratingRow: {
    flexDirection: "row",
    gap: space(2),
  },
  ratingScale: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space(1.5),
  },
  ratingDot: {
    flex: 1,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
  },
  ratingDotSel: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  ratingDotAccent: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
});
