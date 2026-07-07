import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Divider, Screen } from "@/components/ui/primitives";
import { HeaderBar } from "@/components/ui/HeaderBar";
import { Segmented } from "@/components/ui/Segmented";
import { ExerciseRow, summarizeSetParts, summarizeSets } from "@/components/workout/ExerciseRow";
import { ExerciseSwapButton, ExerciseSwapSheet } from "@/components/workout/ExerciseSwapSheet";
import { planExerciseForActiveSlug } from "@/engines/exercise-swap";
import { PlanHeroCard } from "@/components/workout/PlanHeroCard";
import { colors, radius, space } from "@/theme";
import { prescriptionForActivePlan, profileForToday, useStore } from "@/store";
import { displayPlanName, planDurationWeeks, weekSchedule } from "@/engines/catalog";
import { projectWeeks } from "@/engines/projection";
import { programWeekFromStart, todayISO } from "@/engines/dates";
import type { PrescribedSet } from "@/engines/types";

export default function Workouts() {
  const state = useStore();
  const swapExercise = useStore((s) => s.swapExercise);
  const [tab, setTab] = useState<"today" | "week">("today");
  const [swapTarget, setSwapTarget] = useState<{ planSlug: string; activeSlug: string } | null>(null);

  const data = useMemo(
    () => (state.onboarded ? prescriptionForActivePlan(state) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.activePlanName,
      state.activePlanName ? state.planProgress[state.activePlanName]?.rev : 0,
      state.activePlanName ? JSON.stringify(state.planProgress[state.activePlanName]?.exerciseSwaps ?? {}) : "",
      state.onboarded,
    ]
  );

  if (!data) {
    return (
      <Screen>
        <HeaderBar title="Workouts" />
        <Card flat style={{ alignItems: "center", padding: space(8) }}>
          <AppText variant="body" tone="ink2" style={{ textAlign: "center", marginBottom: space(4) }}>
            Complete onboarding to get your plan.
          </AppText>
          <Button label="Start Onboarding" kind="accent" size="md" onPress={() => router.push("/onboarding")} />
        </Card>
      </Screen>
    );
  }

  const { plan, progress, day, rx, swaps } = data;
  const weekNo = Math.min(planDurationWeeks(plan), programWeekFromStart(progress.startedISO, todayISO()));

  const swapPlanExercise = swapTarget
    ? day.exercises.find((e) => e.slug === swapTarget.planSlug) ?? null
    : null;

  // Group today's prescribed sets by exercise, in order.
  const groups: { slug: string; name: string; sets: PrescribedSet[]; planSlug: string }[] = [];
  for (const s of rx.sets) {
    const last = groups[groups.length - 1];
    if (last && last.slug === s.slug) last.sets.push(s);
    else {
      const planEx = planExerciseForActiveSlug(day.exercises, s.slug, swaps);
      groups.push({
        slug: s.slug,
        name: s.name,
        sets: [s],
        planSlug: planEx?.slug ?? s.slug,
      });
    }
  }

  return (
    <Screen>
      <HeaderBar title="Workouts" />

      {/* Plan card — entry to plan management */}
      <PlanHeroCard
        planName={displayPlanName(plan.plan)}
        todayLabel={day.day}
        weekNo={weekNo}
        totalWeeks={planDurationWeeks(plan)}
        onPress={() => router.push("/plans")}
      />

      <View style={{ marginTop: space(4), marginBottom: space(2) }}>
        <Segmented
          options={[
            { value: "today", label: "Today's Workout" },
            { value: "week", label: "Full Week" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {tab === "today" ? (
        <Animated.View entering={FadeIn.duration(160)}>
          <Card style={{ paddingVertical: space(1), marginTop: space(1) }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: space(4),
                paddingTop: space(3),
                paddingBottom: space(2),
              }}
            >
              <AppText variant="captionMedium" tone="ink2">
                {groups.length} {groups.length === 1 ? "exercise" : "exercises"}
              </AppText>
              {state.activeSession ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
                  <AppText variant="micro" tone="accent">
                    IN PROGRESS
                  </AppText>
                </View>
              ) : null}
            </View>
            <Divider />
            {groups.map((g, i) => {
              const parts = summarizeSetParts(g.sets, rx.units);
              const planEx = day.exercises.find((e) => e.slug === g.planSlug);
              const canSwap = planEx && planEx.alternates.length > 0;
              return (
                <View key={`${g.slug}-${i}`}>
                  {i > 0 && <Divider inset={space(15)} />}
                  <ExerciseRow
                    slug={g.slug}
                    name={g.name}
                    detail={parts?.detail}
                    setCount={parts?.setCount}
                    compact
                    showHelp={false}
                    trailing={
                      canSwap ? (
                        <ExerciseSwapButton
                          onPress={() => setSwapTarget({ planSlug: g.planSlug, activeSlug: g.slug })}
                        />
                      ) : undefined
                    }
                  />
                </View>
              );
            })}
          </Card>

          <ExerciseSwapSheet
            visible={!!swapTarget}
            onClose={() => setSwapTarget(null)}
            planExercise={swapPlanExercise ?? null}
            activeSlug={swapTarget?.activeSlug ?? ""}
            onSelect={(slug) => swapTarget && swapExercise(swapTarget.planSlug, slug)}
          />

          {rx.messages.length > 0 && (
            <AppText variant="caption" tone="ink3" style={{ marginTop: space(3) }} numberOfLines={2}>
              {rx.messages[0].text}
            </AppText>
          )}

          <Button
            label={state.activeSession ? "Resume recording" : "Record this workout"}
            kind="accent"
            style={{ marginTop: space(5) }}
            onPress={() => router.push("/record")}
          />
        </Animated.View>
      ) : (
        <WeekView />
      )}
    </Screen>
  );
}

const PROJECTED_WEEKS = 8;

function WeekView() {
  const state = useStore();
  const data = prescriptionForActivePlan(state)!;
  const { plan, progress, rx } = data;

  // Rest-day placement for this plan's week, sourced from its muscleandstrength.com page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const schedule = useMemo(() => weekSchedule(plan), [plan.plan]);
  const firstTrainSlot = Math.max(schedule.indexOf(true), 0);

  const [week, setWeek] = useState(1);
  const [open, setOpen] = useState<number | null>(firstTrainSlot);

  // Replay the progression engine 8 weeks forward from the current state.
  const projection = useMemo(
    () => projectWeeks(plan.plan, profileForToday(progress), progress.dayCursor, PROJECTED_WEEKS),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan.plan, progress.rev]
  );

  const rotates = plan.days.length !== plan.daysPerWeek;
  const current = projection[week - 1];

  // Slot the week's training days into their scheduled positions; rest slots stay null.
  const slots = useMemo(() => {
    let t = 0;
    return schedule.map((isTrain) => (isTrain ? current.days[t++] : null));
  }, [schedule, current]);

  return (
    <Animated.View entering={FadeIn.duration(160)}>
      {/* Week selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -space(5), marginTop: space(2) }}
        contentContainerStyle={{ paddingHorizontal: space(5), gap: space(2) }}
      >
        {projection.map((w) => {
          const active = w.week === week;
          return (
            <Pressable
              key={w.week}
              onPress={() => {
                setWeek(w.week);
                setOpen(firstTrainSlot);
              }}
              style={{
                paddingHorizontal: space(4),
                paddingVertical: space(2),
                borderRadius: radius.full,
                backgroundColor: active ? colors.ink : colors.surface,
              }}
            >
              <AppText variant="captionMedium" tone={active ? "onAccent" : "ink2"}>
                Week {w.week}
                {w.week === 1 ? " · now" : ""}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      <AppText variant="caption" tone="ink3" style={{ marginVertical: space(3) }}>
        {week === 1
          ? rotates
            ? `Rotates ${plan.days.length} workouts across ${plan.daysPerWeek} training days.`
            : `Your ${plan.daysPerWeek} scheduled days. Tap a day to see its exercises.`
          : "Projected — assumes you hit your targets. Difficulty ratings after each exercise recalibrate these weights."}
      </AppText>

      <View style={{ gap: space(2.5) }}>
        {slots.map((day, i) => {
          if (!day) return <RestDayCard key={`${week}-${i}`} />;
          const isOpen = open === i;
          const isNext = week === 1 && i === firstTrainSlot;
          return (
            <Card key={`${week}-${i}`} flat style={{ padding: 0, overflow: "hidden" }}>
              <Pressable
                onPress={() => setOpen(isOpen ? null : i)}
                style={{ flexDirection: "row", alignItems: "center", padding: space(4) }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: isNext ? colors.ink : colors.surfaceAlt,
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: space(3),
                  }}
                >
                  <AppText variant="captionMedium" tone={isNext ? "onAccent" : "ink2"}>
                    {i + 1}
                  </AppText>
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyMedium">{day.label}</AppText>
                  <AppText variant="caption" tone="ink3">
                    {day.exercises.length} exercises{isNext ? " · up next" : ""}
                  </AppText>
                </View>
                <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.ink3} />
              </Pressable>
              {isOpen && (
                <View style={{ paddingHorizontal: space(4), paddingBottom: space(2), backgroundColor: colors.bg }}>
                  {day.exercises.map((ex, j) => (
                    <View key={`${ex.slug}-${j}`}>
                      {j > 0 && <Divider inset={space(17)} />}
                      <ExerciseRow
                        slug={ex.slug}
                        name={ex.name}
                        detail={summarizeSets(ex.sets, rx.units)}
                        showHelp={false}
                      />
                    </View>
                  ))}
                </View>
              )}
            </Card>
          );
        })}
      </View>
    </Animated.View>
  );
}

function RestDayCard() {
  return (
    <Card flat style={{ flexDirection: "row", alignItems: "center", opacity: 0.6 }}>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: colors.surfaceAlt,
          alignItems: "center",
          justifyContent: "center",
          marginRight: space(3),
        }}
      >
        <Ionicons name="moon-outline" size={16} color={colors.ink3} />
      </View>
      <AppText variant="bodyMedium" tone="ink3">
        Rest Day
      </AppText>
    </Card>
  );
}
