import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Chip, Divider, ImagePlaceholder, Screen } from "@/components/ui/primitives";
import { HeaderBar } from "@/components/ui/HeaderBar";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Sheet } from "@/components/ui/Sheet";
import { colors, radius, space } from "@/theme";
import { uiImageSource } from "@/media/ui-images";
import { mealProfileFrom, useStore } from "@/store";
import { ALL_FOODS, mealEngine } from "@/engines/meal";
import { todayISO } from "@/engines/dates";

type Pick = { mode: "swap"; itemIdx: number } | { mode: "add" };

export default function Meals() {
  const answers = useStore((s) => s.answers);
  const onboarded = useStore((s) => s.onboarded);
  const today = todayISO();
  const plan = useStore((s) => s.mealPlans[today]);
  const log = useStore((s) => s.mealLogs[today]);
  const getMealPlan = useStore((s) => s.getMealPlan);
  const regenerateMealPlan = useStore((s) => s.regenerateMealPlan);
  const logPlannedSlot = useStore((s) => s.logPlannedSlot);
  const applyMealSwap = useStore((s) => s.applyMealSwap);
  const addMealItem = useStore((s) => s.addMealItem);
  const removeMealItem = useStore((s) => s.removeMealItem);

  const [manageSlot, setManageSlot] = useState<number | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [foodQuery, setFoodQuery] = useState("");

  const closeManage = () => {
    setManageSlot(null);
    setPick(null);
    setFoodQuery("");
  };

  useEffect(() => {
    if (onboarded && !plan) getMealPlan(today);
  }, [onboarded, plan, getMealPlan, today]);

  const targets = useMemo(() => (answers ? mealEngine.computeTargets(mealProfileFrom(answers)) : null), [answers]);

  const summary = useMemo(() => {
    if (!targets) return null;
    return mealEngine.daySummary(targets, log ?? { date: today, entries: [] });
  }, [targets, log, today]);

  const suggestions = useMemo(() => {
    if (!targets || !answers) return null;
    return mealEngine.suggestForRemaining(mealProfileFrom(answers), targets, log ?? { date: today, entries: [] }, 4);
  }, [targets, answers, log, today]);

  const manageSlotData = manageSlot !== null && plan ? plan.slots[manageSlot] : null;

  const recommended = useMemo(() => {
    if (!pick || pick.mode !== "swap" || !manageSlotData || !answers) return [];
    return mealEngine.swapOptions(mealProfileFrom(answers), plan, manageSlot as number, pick.itemIdx, 5);
  }, [pick, manageSlot, manageSlotData, plan, answers]);

  const foodPool = useMemo(() => {
    if (!pick || !manageSlotData || !answers) return [];
    const usedIds = new Set(manageSlotData.items.map((it: any) => it.item.id));
    const exclusions = answers.dietExclusions ?? [];
    let items = ALL_FOODS.filter(
      (f) => f.meal_times.includes(manageSlotData.mealTime) && !exclusions.includes(f.protein_source) && !usedIds.has(f.id)
    );
    const q = foodQuery.trim().toLowerCase();
    if (q) items = items.filter((f) => f.name.toLowerCase().includes(q));
    return items.slice(0, 60);
  }, [pick, manageSlotData, answers, foodQuery]);

  if (!onboarded || !answers || !targets || !summary) {
    return (
      <Screen>
        <HeaderBar title="Meals" />
        <Card flat style={{ alignItems: "center", padding: space(8) }}>
          <AppText variant="body" tone="ink2" style={{ textAlign: "center", marginBottom: space(4) }}>
            Onboarding builds your meal plan — calories, macros and a day of Pakistani food that fits.
          </AppText>
          <Button label="Start Onboarding" kind="accent" size="md" onPress={() => router.push("/onboarding")} />
        </Card>
      </Screen>
    );
  }

  // Per-slot, per-item logged state (an item is "eaten" once an entry exists
  // for this slot with its itemId).
  const isItemLogged = (slotIdx: number, itemId: number) =>
    (log?.entries ?? []).some((e: any) => e.slot === slotIdx && e.itemId === itemId);

  const chooseRecommended = (opt: any) => {
    if (!pick || pick.mode !== "swap" || manageSlot === null) return;
    applyMealSwap(today, manageSlot, pick.itemIdx, opt);
    setPick(null);
    setFoodQuery("");
  };

  const chooseFood = (food: any) => {
    if (!pick || manageSlot === null || !plan) return;
    if (pick.mode === "swap") {
      const opt = mealEngine.swapOptionFor(plan, manageSlot, pick.itemIdx, food.id);
      if (opt) applyMealSwap(today, manageSlot, pick.itemIdx, opt);
    } else {
      addMealItem(today, manageSlot, food.id);
    }
    setPick(null);
    setFoodQuery("");
  };

  return (
    <Screen>
      <HeaderBar
        title="Meals"
        right={
          <Pressable onPress={() => router.push("/all-foods")} style={{ padding: space(2) }} hitSlop={4}>
            <Ionicons name="search-outline" size={23} color={colors.ink} />
          </Pressable>
        }
      />

      {/* Header card */}
      <ImagePlaceholder dark source={uiImageSource("meal-plan-card")} style={{ borderRadius: radius.xl, padding: space(5), minHeight: 132 }}>
        <AppText variant="micro" style={{ color: "rgba(255,255,255,0.65)", textTransform: "uppercase" }}>
          {targets.goalLabel} · {targets.adjPct > 0 ? "+" : ""}
          {targets.adjPct}% of maintenance
        </AppText>
        <View style={{ flex: 1, justifyContent: "flex-end", marginTop: space(6) }}>
          <AppText variant="title" tone="onAccent">
            {targets.kcal.toLocaleString()} kcal a day
          </AppText>
          <AppText variant="caption" style={{ color: "rgba(255,255,255,0.72)", marginTop: 2 }}>
            {targets.protein_g}g protein · {targets.carbs_g}g carbs · {targets.fat_g}g fat · {targets.fiber_g}g fiber
            {targets.etaWeeks ? ` · goal in ~${targets.etaWeeks} wks` : ""}
          </AppText>
        </View>
      </ImagePlaceholder>

      {/* Rings */}
      <Card style={{ marginTop: space(4) }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-around" }}>
          <ProgressRing
            size={116}
            strokeWidth={10}
            progress={summary.kcal.consumed / Math.max(summary.kcal.target, 1)}
            color={summary.kcal.status === "over" ? colors.accent : colors.ink}
            centerTop={String(Math.max(0, summary.kcal.remaining))}
            centerBottom="KCAL LEFT"
          />
          <View style={{ gap: space(3) }}>
            {(
              [
                ["Protein", summary.protein],
                ["Carbs", summary.carbs],
                ["Fat", summary.fat],
                ["Fiber", summary.fiber],
              ] as const
            ).map(([label, m]) => (
              <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: space(3) }}>
                <ProgressRing
                  size={40}
                  strokeWidth={5}
                  progress={m.consumed / Math.max(m.target, 1)}
                  color={m.status === "over" ? colors.accent : colors.ink}
                />
                <View>
                  <AppText variant="captionMedium">{label}</AppText>
                  <AppText variant="micro" tone="ink3">
                    {m.consumed}/{m.target}g
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </View>
      </Card>

      {/* Today's plan */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space(6), marginBottom: space(2) }}>
        <AppText variant="heading">Today's plan</AppText>
        <Pressable onPress={() => regenerateMealPlan(today)} style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: space(1) }}>
          <Ionicons name="refresh" size={15} color={colors.ink2} />
          <AppText variant="captionMedium" tone="ink2">
            New plan
          </AppText>
        </Pressable>
      </View>

      {plan && (
        <View style={{ gap: space(3) }}>
          {plan.slots.map((slot: any, slotIdx: number) => {
            const loggedCount = slot.items.filter((it: any) => isItemLogged(slotIdx, it.item.id)).length;
            const allLogged = loggedCount === slot.items.length && slot.items.length > 0;
            return (
              <Card key={slotIdx} flat={allLogged}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space(2), marginBottom: space(2) }}>
                  <AppText
                    variant="captionMedium"
                    tone="ink3"
                    numberOfLines={1}
                    style={{ flex: 1, textTransform: "uppercase" }}
                  >
                    {slot.name}
                  </AppText>
                  <AppText variant="micro" tone="ink3" numberOfLines={1} style={{ flexShrink: 0 }}>
                    {Math.round(slot.totals.kcal)} kcal · {Math.round(slot.totals.protein_g)}g protein
                  </AppText>
                </View>

                {slot.items.map((it: any, itemIdx: number) => {
                  const itemLogged = isItemLogged(slotIdx, it.item.id);
                  return (
                    <View key={`${it.item.id}-${itemIdx}`}>
                      {itemIdx > 0 && <Divider />}
                      <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: space(2) }}>
                        <View style={{ flex: 1 }}>
                          <AppText variant="bodyMedium" tone={itemLogged ? "ink3" : "ink"}>
                            {it.item.name}
                            {it.filler ? "  ·  top-up" : ""}
                          </AppText>
                          <AppText variant="caption" tone="ink3">
                            {it.portions} × {it.item.portion.unit} · {Math.round(it.macros.kcal)} kcal
                          </AppText>
                        </View>
                        {/* Per-item "I ate this one" check */}
                        <Pressable
                          onPress={() => !itemLogged && logPlannedSlot(today, slotIdx, itemIdx)}
                          disabled={itemLogged}
                          hitSlop={4}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 15,
                            borderWidth: itemLogged ? 0 : 1.5,
                            borderColor: colors.lineStrong,
                            backgroundColor: itemLogged ? colors.ink : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                            marginLeft: space(1),
                          }}
                        >
                          {itemLogged && <Ionicons name="checkmark" size={16} color={colors.onAccent} />}
                        </Pressable>
                      </View>
                    </View>
                  );
                })}

                <View style={{ flexDirection: "row", alignItems: "center", gap: space(2), marginTop: space(2) }}>
                  <Button
                    label="Adjust"
                    kind="outline"
                    size="sm"
                    onPress={() => {
                      setManageSlot(slotIdx);
                      setPick(null);
                      setFoodQuery("");
                    }}
                  />
                  <Button
                    label={allLogged ? "Logged ✓" : loggedCount > 0 ? "Ate the rest too" : "I ate this"}
                    kind={allLogged ? "outline" : "primary"}
                    size="sm"
                    disabled={allLogged}
                    style={{ flex: 1 }}
                    onPress={() => logPlannedSlot(today, slotIdx)}
                  />
                </View>
              </Card>
            );
          })}

          {/* Off-plan logging */}
          <Button
            label="Ate something else too?  Log it"
            kind="outline"
            size="md"
            onPress={() => router.push({ pathname: "/all-foods", params: { log: "1" } })}
          />
        </View>
      )}

      {/* What should I eat now */}
      {suggestions && suggestions.suggestions.length > 0 && (
        <View style={{ marginTop: space(6) }}>
          <AppText variant="heading" style={{ marginBottom: space(1) }}>
            Still hungry?
          </AppText>
          <AppText variant="caption" tone="ink3" style={{ marginBottom: space(2) }}>
            Fits your remaining {suggestions.remaining.kcal} kcal · {suggestions.remaining.protein_g}g protein.
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
            {suggestions.suggestions.map((s: any) => (
              <Chip
                key={s.item.id}
                label={`${s.item.name} · ${Math.round(s.macros.kcal)} kcal`}
                onPress={() =>
                  useStore.getState().logCustomFood(today, { itemId: s.item.id, portions: s.portions, source: "suggestion" })
                }
              />
            ))}
          </View>
          <AppText variant="micro" tone="ink3" style={{ marginTop: space(3) }}>
            Tap to log. Estimates assume homemade preparation — not medical advice.
          </AppText>
        </View>
      )}

      {/* Manage-slot sheet: one edit icon per meal time opens swap / add / remove,
          instead of stacking extra icons on every row. */}
      <Sheet
        visible={manageSlot !== null}
        onClose={closeManage}
        title={pick ? (pick.mode === "add" ? `Add to ${manageSlotData?.name ?? ""}` : "Swap for…") : manageSlotData?.name}
      >
        {manageSlotData && !pick && (
          <View style={{ paddingBottom: space(6) }}>
            {manageSlotData.items.map((it: any, itemIdx: number) => {
              const itemLogged = isItemLogged(manageSlot as number, it.item.id);
              return (
                <View key={`${it.item.id}-${itemIdx}`}>
                  {itemIdx > 0 && <Divider />}
                  <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: space(2.5) }}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodyMedium" tone={itemLogged ? "ink3" : "ink"}>
                        {it.item.name}
                      </AppText>
                      <AppText variant="caption" tone="ink3">
                        {it.portions} × {it.item.portion.unit} · {Math.round(it.macros.kcal)} kcal
                      </AppText>
                    </View>
                    {itemLogged ? (
                      <AppText variant="micro" tone="ink3">
                        eaten
                      </AppText>
                    ) : (
                      <View style={{ flexDirection: "row", gap: space(1) }}>
                        <Pressable onPress={() => setPick({ mode: "swap", itemIdx })} hitSlop={6} style={{ padding: space(2) }}>
                          <Ionicons name="swap-horizontal" size={18} color={colors.ink3} />
                        </Pressable>
                        <Pressable
                          onPress={() => manageSlotData.items.length > 1 && removeMealItem(today, manageSlot as number, itemIdx)}
                          disabled={manageSlotData.items.length <= 1}
                          hitSlop={6}
                          style={{ padding: space(2) }}
                        >
                          <Ionicons
                            name="close-circle-outline"
                            size={18}
                            color={manageSlotData.items.length <= 1 ? colors.line : colors.ink3}
                          />
                        </Pressable>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
            <Pressable
              onPress={() => setPick({ mode: "add" })}
              style={{ flexDirection: "row", alignItems: "center", gap: space(2), paddingVertical: space(3), marginTop: space(1) }}
            >
              <Ionicons name="add-circle-outline" size={20} color={colors.accent} />
              <AppText variant="bodyMedium" tone="accent">
                Add a food
              </AppText>
            </Pressable>
          </View>
        )}

        {manageSlotData && pick && (
          <View style={{ paddingBottom: space(6) }}>
            <Pressable
              onPress={() => {
                setPick(null);
                setFoodQuery("");
              }}
              hitSlop={6}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: space(3), alignSelf: "flex-start" }}
            >
              <Ionicons name="chevron-back" size={16} color={colors.ink2} />
              <AppText variant="captionMedium" tone="ink2">
                Back
              </AppText>
            </Pressable>

            {pick.mode === "swap" && recommended.length > 0 && (
              <View style={{ marginBottom: space(4) }}>
                <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
                  Recommended
                </AppText>
                <View style={{ gap: space(2) }}>
                  {recommended.map((opt: any) => (
                    <Pressable
                      key={`rec-${opt.item.id}`}
                      onPress={() => chooseRecommended(opt)}
                      style={{ flexDirection: "row", alignItems: "center", padding: space(3.5), borderRadius: radius.md, backgroundColor: colors.surface }}
                    >
                      <View style={{ flex: 1 }}>
                        <AppText variant="bodyMedium">{opt.item.name}</AppText>
                        <AppText variant="caption" tone="ink3">
                          {opt.portions} × {opt.item.portion.unit}
                        </AppText>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <AppText variant="caption" tone={Math.abs(opt.deltaKcal) <= 40 ? "ink2" : "accent"}>
                          {opt.deltaKcal >= 0 ? "+" : ""}
                          {opt.deltaKcal} kcal
                        </AppText>
                        <AppText variant="micro" tone="ink3">
                          {opt.deltaProtein >= 0 ? "+" : ""}
                          {opt.deltaProtein}g protein
                        </AppText>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
              All foods
            </AppText>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: space(2),
                backgroundColor: colors.surface,
                borderRadius: radius.md,
                paddingHorizontal: space(3),
                marginBottom: space(3),
              }}
            >
              <Ionicons name="search" size={16} color={colors.ink3} />
              <TextInput
                style={{ flex: 1, fontSize: 14, color: colors.ink, paddingVertical: space(2.5) }}
                placeholder="Search foods…"
                placeholderTextColor={colors.ink3}
                value={foodQuery}
                onChangeText={setFoodQuery}
              />
            </View>
            <View>
              {foodPool.map((food: any) => (
                <Pressable
                  key={food.id}
                  onPress={() => chooseFood(food)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingVertical: space(2.5),
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.line,
                  }}
                >
                  <AppText variant="bodyMedium" style={{ flex: 1 }} numberOfLines={1}>
                    {food.name}
                  </AppText>
                  <AppText variant="caption" tone="ink3">
                    {food.kcal} kcal
                  </AppText>
                </Pressable>
              ))}
              {foodPool.length === 0 && (
                <AppText variant="body" tone="ink3" style={{ textAlign: "center", padding: space(4) }}>
                  No matches.
                </AppText>
              )}
            </View>
          </View>
        )}
      </Sheet>
    </Screen>
  );
}
