import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Chip, ImagePlaceholder, Screen } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/Sheet";
import { colors, space } from "@/theme";
import { rationaleForPlan, useStore } from "@/store";
import { PLANS, displayPlanName, planDurationWeeks, planSubtitle, weekSchedule, weekWindow } from "@/engines/catalog";
import { planCoverSource } from "@/media/plan-covers";
import type { EnrichedPlan } from "@/engines/types";

export default function PlansScreen() {
  const state = useStore();
  const switchPlan = useStore((s) => s.switchPlan);
  const [selected, setSelected] = useState<EnrichedPlan | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/workouts"));

  const active = state.activePlanName;
  const assigned = state.assignedPlanName;

  const ordered = [...PLANS].sort((a, b) => {
    const rank = (p: EnrichedPlan) => (p.plan === active ? 0 : p.plan === assigned ? 1 : 2);
    return rank(a) - rank(b);
  });

  // The plan's next 7-day window, with rest days placed per its published schedule.
  let weekSlots: ({ day: EnrichedPlan["days"][number]; dayIndex: number } | null)[] = [];
  if (selected) {
    const trainingDays = weekWindow(selected, 0);
    let t = 0;
    weekSlots = weekSchedule(selected).map((isTrain) => (isTrain ? trainingDays[t++] : null));
  }

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space(4), marginBottom: space(2) }}>
        <AppText variant="title">All plans</AppText>
        <Pressable onPress={close} style={{ padding: space(2) }}>
          <Ionicons name="close" size={24} color={colors.ink} />
        </Pressable>
      </View>
      <AppText variant="caption" tone="ink2" style={{ marginBottom: space(4) }}>
        16 programs. Your progress is kept separately per plan — switch away and back any time, nothing is lost.
      </AppText>

      <View style={{ gap: space(3) }}>
        {ordered.map((p) => {
          const isActive = p.plan === active;
          const isAssigned = p.plan === assigned;
          const hasProgress = !!state.planProgress[p.plan]?.dayCursor;
          return (
            <Card key={p.plan} flat={!isActive} onPress={() => setSelected(p)} style={{ padding: 0, overflow: "hidden" }}>
              <View style={{ flexDirection: "row" }}>
                <ImagePlaceholder style={{ width: 84 }} dark={isActive} source={planCoverSource(p.plan) ?? undefined} />
                <View style={{ flex: 1, padding: space(3.5) }}>
                  <View style={{ flexDirection: "row", gap: space(2), marginBottom: space(1), flexWrap: "wrap" }}>
                    {isActive && <Chip label="ACTIVE" accent />}
                    {isAssigned && !isActive && <Chip label="RECOMMENDED" />}
                    {hasProgress && !isActive && <Chip label="IN PROGRESS" />}
                  </View>
                  <AppText variant="bodyMedium" numberOfLines={2}>
                    {displayPlanName(p.plan)}
                  </AppText>
                  <AppText variant="caption" tone="ink2" numberOfLines={1} style={{ marginTop: 1 }}>
                    {planSubtitle(p.plan)}
                  </AppText>
                  <AppText variant="caption" tone="ink3" style={{ marginTop: 2 }}>
                    {p.level} · {p.daysPerWeek} days/wk · {p.split}
                  </AppText>
                </View>
                <View style={{ justifyContent: "center", paddingRight: space(3) }}>
                  <Ionicons name="chevron-forward" size={18} color={colors.ink3} />
                </View>
              </View>
            </Card>
          );
        })}
      </View>

      <Sheet visible={selected !== null} onClose={() => setSelected(null)} title={selected ? displayPlanName(selected.plan) : undefined}>
        {selected && (
          <View style={{ paddingBottom: space(6) }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2), marginBottom: space(4) }}>
              <Chip label={`${selected.daysPerWeek} days/week`} />
              <Chip label={selected.split} />
              <Chip label={selected.level} />
              <Chip label={`${planDurationWeeks(selected)} weeks`} />
              <Chip label={selected.progressionModel} />
            </View>

            <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(1) }}>
              {selected.plan === state.assignedPlanName ? "Why this plan was picked for you" : "How it fits your answers"}
            </AppText>
            <AppText variant="body" tone="ink2" style={{ marginBottom: space(4) }}>
              {rationaleForPlan(state, selected.plan)}
            </AppText>

            <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
              The week
            </AppText>
            <View style={{ gap: space(1.5), marginBottom: space(5) }}>
              {weekSlots.map((slot, i) =>
                slot ? (
                  <View key={`${slot.day.day}-${i}`} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <AppText variant="body" tone="ink2" style={{ flex: 1 }} numberOfLines={1}>
                      {slot.day.day}
                    </AppText>
                    <AppText variant="caption" tone="ink3">
                      {slot.day.exercises.length} exercises
                    </AppText>
                  </View>
                ) : (
                  <View key={`rest-${i}`} style={{ flexDirection: "row", justifyContent: "space-between", opacity: 0.6 }}>
                    <AppText variant="body" tone="ink3" style={{ flex: 1 }} numberOfLines={1}>
                      Rest Day
                    </AppText>
                  </View>
                )
              )}
            </View>

            {state.planProgress[selected.plan]?.dayCursor ? (
              <AppText variant="caption" tone="ink3" style={{ marginBottom: space(3) }}>
                Progress on this plan: {state.planProgress[selected.plan].dayCursor} workouts — preserved if you switch.
              </AppText>
            ) : null}

            {selected.plan === state.activePlanName ? (
              <Button label="This is your active plan" kind="outline" disabled />
            ) : (
              <Button
                label="Switch to this plan"
                kind="primary"
                onPress={() => {
                  switchPlan(selected.plan);
                  setSelected(null);
                  close();
                }}
              />
            )}
          </View>
        )}
      </Sheet>
    </Screen>
  );
}
