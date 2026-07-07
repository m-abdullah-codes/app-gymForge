import { useMemo } from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "@/components/ui/AppText";
import { Bar, Card, Chip } from "@/components/ui/primitives";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { colors, space } from "@/theme";
import { useStore } from "@/store";
import { displayPlanName, exerciseGroup, planByName, planDurationWeeks, prorate, weeklyTargets } from "@/engines/catalog";
import { addDays, daysBetween, formatRange, remainingDaysInWeek, todayISO, weekStart } from "@/engines/dates";
import { currentWeekProgress, nextMilestone } from "@/engines/streak";
import { GROUP_LABELS, type MuscleGroup } from "@/engines/muscles";

export function TargetsTab() {
  const state = useStore();
  const plan = state.activePlanName ? planByName(state.activePlanName) : null;
  const progress = state.activePlanName ? state.planProgress[state.activePlanName] : null;

  const data = useMemo(() => {
    if (!plan || !progress || !state.streak) return null;
    const today = todayISO();
    const ws = weekStart(today);

    // Sessions this week (any plan) → completed sets per group + cardio count
    const thisWeek = state.sessions.filter((s) => s.dateISO >= ws && s.dateISO <= addDays(ws, 6));
    const done: Record<MuscleGroup, number> = { push: 0, pull: 0, legs: 0, core: 0 };
    let cardioDone = 0;
    for (const s of thisWeek) {
      for (const set of s.sets) {
        if (set.isWarmup) continue;
        if (set.weightKg === null) {
          cardioDone++;
          continue;
        }
        const g = exerciseGroup(set.slug);
        if (g) done[g]++;
      }
    }

    // Targets from the week window at the start of this week
    const scheduledThisWeek = thisWeek.filter((s) => s.planName === plan.plan && !s.manual).length;
    const cursorAtWeekStart = Math.max(0, progress.dayCursor - scheduledThisWeek);
    const targets = weeklyTargets(plan, cursorAtWeekStart);

    // Prorate if the plan started mid-week this week
    const startedThisWeek = weekStart(progress.startedISO) === ws && progress.startedISO > ws;
    const factor = (t: number) => (startedThisWeek ? prorate(t, remainingDaysInWeek(progress.startedISO)) : t);

    const weekNo = Math.min(planDurationWeeks(plan), Math.floor(daysBetween(progress.startedISO, today) / 7) + 1);
    const wk = currentWeekProgress(state.streak, state.sessions);

    // Coach hint: any muscle group's weekly target outside the 10–20 band
    const hints: string[] = [];
    for (const g of ["push", "pull", "legs"] as MuscleGroup[]) {
      const t = factor(targets.groups[g]);
      if (t > 0 && t < 10) hints.push(`${GROUP_LABELS[g]} is scheduled below the 10–20 set growth band (${t}) — fine for strength blocks.`);
      else if (t > 20) hints.push(`${GROUP_LABELS[g]} is scheduled above 20 sets (${t}) — watch recovery.`);
    }

    return { ws, targets, done, cardioDone, factor, weekNo, wk, hints, startedThisWeek };
  }, [plan, progress, state.sessions, state.streak]);

  if (!plan || !progress || !data || !state.streak) return null;

  const rings: { g: MuscleGroup; label: string }[] = [
    { g: "push", label: "PUSH" },
    { g: "pull", label: "PULL" },
    { g: "legs", label: "LEGS" },
  ];

  return (
    <View style={{ gap: space(4) }}>
      {/* Header */}
      <View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <AppText variant="heading">
            Week {data.weekNo} of {planDurationWeeks(plan)} · {displayPlanName(plan.plan)}
          </AppText>
          {data.targets.cardioCount > 0 && <Chip label={`+${data.targets.cardioCount} cardio`} />}
        </View>
        <AppText variant="caption" tone="ink3" style={{ marginTop: 2 }}>
          {formatRange(data.ws, addDays(data.ws, 6))}
          {data.startedThisWeek ? " · prorated for a mid-week start" : ""}
        </AppText>
        <Bar
          progress={Math.min(1, (daysBetween(data.ws, todayISO()) + 1) / 7)}
          style={{ marginTop: space(2.5) }}
        />
      </View>

      {/* Module A — group rings */}
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
          {rings.map(({ g, label }) => {
            const target = data.factor(data.targets.groups[g]);
            const doneN = data.done[g];
            const remaining = Math.max(0, target - doneN);
            return (
              <View key={g} style={{ alignItems: "center", gap: space(2) }}>
                <ProgressRing
                  size={96}
                  progress={target > 0 ? doneN / target : 0}
                  color={doneN > target && target > 0 ? colors.accent : colors.ink}
                  centerTop={String(remaining)}
                  centerBottom={remaining === 0 ? "DONE" : "LEFT"}
                />
                <View style={{ alignItems: "center" }}>
                  <AppText variant="captionMedium">{label}</AppText>
                  <AppText variant="micro" tone="ink3">
                    {doneN}/{target} sets
                  </AppText>
                </View>
              </View>
            );
          })}
        </View>
        {/* Core chip */}
        {data.targets.groups.core > 0 && (
          <View style={{ flexDirection: "row", justifyContent: "center", marginTop: space(4) }}>
            <Chip label={`Core ${data.done.core}/${data.factor(data.targets.groups.core)} sets`} />
          </View>
        )}
      </Card>

      {/* Module B — streak card */}
      <Card flat>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space(4) }}>
          <View style={{ alignItems: "center" }}>
            <Ionicons name="flame" size={34} color={state.streak.paused ? colors.ink3 : colors.accent} />
            <AppText variant="stat">{state.streak.current}</AppText>
            <AppText variant="micro" tone="ink3">
              WEEKS
            </AppText>
          </View>
          <View style={{ flex: 1, gap: space(2) }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <AppText variant="captionMedium" tone="ink2">
                This week
              </AppText>
              <AppText variant="captionMedium">
                {data.wk.valid}/{data.wk.target} sessions{data.wk.met ? " ✓" : ""}
              </AppText>
            </View>
            <Bar progress={data.wk.target > 0 ? data.wk.valid / data.wk.target : 0} color={data.wk.met ? colors.accent : colors.ink} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
                {[0, 1].map((i) => (
                  <Ionicons
                    key={i}
                    name={i < state.streak!.shields ? "shield" : "shield-outline"}
                    size={15}
                    color={i < state.streak!.shields ? colors.ink : colors.ink3}
                  />
                ))}
                <AppText variant="micro" tone="ink3" style={{ marginLeft: 2 }}>
                  {state.streak.shields} shield{state.streak.shields === 1 ? "" : "s"}
                </AppText>
              </View>
              <AppText variant="micro" tone="ink3">
                next badge · {nextMilestone(state.streak.current)} wks
              </AppText>
            </View>
          </View>
        </View>
        {state.streak.paused && (
          <AppText variant="caption" tone="ink3" style={{ marginTop: space(2) }}>
            Streak paused — weeks won't count against you until you resume.
          </AppText>
        )}
      </Card>

      {/* Coach hint */}
      {data.hints.length > 0 && (
        <View style={{ flexDirection: "row", gap: space(2), paddingHorizontal: space(1) }}>
          <Ionicons name="bulb-outline" size={16} color={colors.ink3} style={{ marginTop: 1 }} />
          <AppText variant="caption" tone="ink3" style={{ flex: 1 }}>
            {data.hints[0]}
          </AppText>
        </View>
      )}
    </View>
  );
}
