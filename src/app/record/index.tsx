import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Screen } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/Sheet";
import { ExerciseThumb } from "@/components/ExerciseThumb";
import { ExerciseSwapButton, ExerciseSwapSheet } from "@/components/workout/ExerciseSwapSheet";
import { colors, space } from "@/theme";
import { prescriptionForActivePlan, useStore } from "@/store";
import type { WorkoutSession } from "@/engines/types";
import { goBack } from "@/engines/nav";

const RECORD_THUMB = 72;
const RECORD_THUMB_H = Math.round(RECORD_THUMB * 1.15);
const SWAP_BADGE = 22;

function useElapsed(startedAt: number | undefined) {
  const [elapsed, setElapsed] = useState("0:00");
  useEffect(() => {
    if (!startedAt) return;
    const update = () => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      setElapsed(h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`);
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return elapsed;
}

function LiveDot() {
  const v = useSharedValue(1);
  useEffect(() => {
    v.value = withRepeat(withTiming(0.25, { duration: 700 }), -1, true);
  }, [v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }, a]} />;
}

export default function Record() {
  const state = useStore();
  const activeSession = useStore((s) => s.activeSession);
  const startRecording = useStore((s) => s.startRecording);
  const discardRecording = useStore((s) => s.discardRecording);
  const finishRecording = useStore((s) => s.finishRecording);
  const swapExercise = useStore((s) => s.swapExercise);

  const [confirmEnd, setConfirmEnd] = useState(false);
  const [summary, setSummary] = useState<WorkoutSession | null>(null);
  const [swapPlanSlug, setSwapPlanSlug] = useState<string | null>(null);

  const planData = useMemo(
    () => (state.onboarded ? prescriptionForActivePlan(state) : null),
    [state]
  );

  const swapPlanExercise = useMemo(() => {
    if (!swapPlanSlug || !planData) return null;
    return planData.day.exercises.find((e) => e.slug === swapPlanSlug) ?? null;
  }, [swapPlanSlug, planData]);

  const swapActiveSlug = useMemo(() => {
    if (!swapPlanSlug || !activeSession) return "";
    return activeSession.exercises.find((e) => (e.planSlug ?? e.slug) === swapPlanSlug)?.slug ?? swapPlanSlug;
  }, [swapPlanSlug, activeSession]);

  useEffect(() => {
    if (!activeSession && !summary) startRecording();
  }, [activeSession, summary]);

  const elapsed = useElapsed(activeSession?.startedAt);

  const doneCount = useMemo(
    () =>
      activeSession?.exercises.reduce(
        (n, ex) => n + ex.sets.filter((s) => s.done && !s.isWarmup).length,
        0
      ) ?? 0,
    [activeSession]
  );

  if (summary) {
    return (
      <Screen scroll={false}>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <AppText variant="micro" tone="accent" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
            Session saved
          </AppText>
          <AppText variant="display" style={{ marginBottom: space(5) }}>
            Good work.
          </AppText>
          <Card flat>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: space(2) }}>
              {[
                [`${Math.max(1, Math.round(summary.durationSec / 60))}m`, "duration"],
                [`${summary.sets.filter((s) => !s.isWarmup && s.weightKg !== null).length}`, "sets"],
                [`${summary.volumeKg.toLocaleString()}${summary.hasBodyweightWork ? "+BW" : ""}`, "volume kg"],
                [`~${summary.kcalEst}`, "kcal est."],
              ].map(([v, l]) => (
                <View key={l} style={{ alignItems: "center" }}>
                  <AppText variant="heading">{v}</AppText>
                  <AppText variant="micro" tone="ink3">
                    {String(l).toUpperCase()}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>
          {summary.credited ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space(2), marginTop: space(4) }}>
              <Ionicons name="flame" size={18} color={colors.accent} />
              <AppText variant="body" tone="ink2">
                Counts toward your weekly streak.
              </AppText>
            </View>
          ) : (
            <AppText variant="caption" tone="ink3" style={{ marginTop: space(4) }}>
              Saved to history — a bit light to earn streak credit this time.
            </AppText>
          )}
          {summary.prCount > 0 && (
            <AppText variant="body" tone="ink2" style={{ marginTop: space(2) }}>
              {summary.prCount} lift{summary.prCount > 1 ? "s" : ""} moving up next session 📈
            </AppText>
          )}
          <Button label="Done" kind="primary" style={{ marginTop: space(8) }} onPress={goBack} />
        </View>
      </Screen>
    );
  }

  if (!activeSession) return <Screen scroll={false}><View /></Screen>;

  return (
    <Screen padded={false} bottomInset={false} style={{ paddingBottom: space(30) }}>
      <View style={styles.timerWrap}>
        <Pressable onPress={goBack} style={styles.headerBtn}>
          <Ionicons name="chevron-down" size={22} color={colors.ink} />
        </Pressable>
        <View style={{ alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
            <LiveDot />
            <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase" }}>
              Recording
            </AppText>
          </View>
          <AppText style={{ fontSize: 44, lineHeight: 50, fontWeight: "700", letterSpacing: -1, color: colors.ink }}>
            {elapsed}
          </AppText>
          <AppText variant="caption" tone="ink3">
            {activeSession.dayName} · {doneCount}/{activeSession.scheduledWorkingSets} sets
          </AppText>
        </View>
        <Pressable onPress={() => setConfirmEnd(true)} style={styles.headerBtn}>
          <Ionicons name="close" size={22} color={colors.ink3} />
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: space(5), gap: space(3) }}>
        {activeSession.exercises.map((ex, exIdx) => {
          const workingSets = ex.sets.filter((s) => !s.isWarmup);
          const doneWorking = workingSets.filter((s) => s.done).length;
          const allDone = workingSets.length > 0 && doneWorking === workingSets.length;
          const planEx = planData?.day.exercises.find((e) => e.slug === (ex.planSlug ?? ex.slug));
          const canSwap = planEx && planEx.alternates.length > 0;

          return (
            <Card key={`${ex.slug}-${exIdx}`} style={{ paddingVertical: space(3) }}>
              <View style={styles.exerciseRowWrap}>
                <Pressable
                  onPress={() => router.push({ pathname: "/record/[exIdx]", params: { exIdx: String(exIdx) } })}
                  style={({ pressed }) => [styles.exerciseRow, pressed && { opacity: 0.85 }]}
                >
                  <ExerciseThumb slug={ex.slug} size={RECORD_THUMB} />
                  <AppText variant="bodyMedium" numberOfLines={2} style={styles.exerciseName}>
                    {ex.name}
                  </AppText>
                  <View style={styles.exerciseStatusIcon}>
                    {allDone ? (
                      <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                    ) : (
                      <Ionicons name="chevron-forward" size={20} color={colors.ink3} />
                    )}
                  </View>
                </Pressable>
                {canSwap ? (
                  <View style={styles.swapBadgeSlot} pointerEvents="box-none">
                    <ExerciseSwapButton
                      variant="badge"
                      onPress={() => setSwapPlanSlug(ex.planSlug ?? ex.slug)}
                    />
                  </View>
                ) : null}
              </View>
            </Card>
          );
        })}

        <ExerciseSwapSheet
          visible={!!swapPlanSlug}
          onClose={() => setSwapPlanSlug(null)}
          planExercise={swapPlanExercise}
          activeSlug={swapActiveSlug}
          onSelect={(slug) => swapPlanSlug && swapExercise(swapPlanSlug, slug)}
        />

        <Button label="Finish workout" kind="accent" style={{ marginTop: space(2) }} onPress={() => setConfirmEnd(true)} />
      </View>

      <Dialog visible={confirmEnd} onClose={() => setConfirmEnd(false)}>
        <AppText variant="title" style={{ marginBottom: space(2) }}>
          Finish this session?
        </AppText>
        <AppText variant="body" tone="ink2" style={{ marginBottom: space(5) }}>
          {doneCount} of {activeSession.scheduledWorkingSets} scheduled sets logged.
        </AppText>
        <Button
          label="Finish & save"
          kind="accent"
          onPress={() => {
            setConfirmEnd(false);
            const s = finishRecording();
            if (s) setSummary(s);
            else goBack();
          }}
        />
        <Button
          label="Discard session"
          kind="ghost"
          size="md"
          style={{ marginTop: space(2) }}
          onPress={() => {
            setConfirmEnd(false);
            discardRecording();
            goBack();
          }}
        />
        <Button label="Keep training" kind="ghost" size="md" style={{ marginTop: space(1) }} onPress={() => setConfirmEnd(false)} />
      </Dialog>
    </Screen>
  );
}

const styles = StyleSheet.create({
  timerWrap: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(4),
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space(2),
  },
  exerciseRowWrap: {
    position: "relative",
    width: "100%",
  },
  exerciseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3.5),
    width: "100%",
    minWidth: 0,
  },
  exerciseName: {
    flex: 1,
    minWidth: 0,
    paddingRight: space(2),
  },
  swapBadgeSlot: {
    position: "absolute",
    left: RECORD_THUMB - SWAP_BADGE + 4,
    top: RECORD_THUMB_H - SWAP_BADGE + 4,
  },
  exerciseStatusIcon: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
});
