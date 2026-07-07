import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { Button, Chip, Screen } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { ExerciseVideoHeader } from "@/components/ExerciseVideoHeader";
import { colors, space } from "@/theme";
import { EXERCISE_LIBRARY } from "@/engines/catalog";
import { MUSCLE_GROUP, GROUP_LABELS, type Muscle } from "@/engines/muscles";
import { goBack } from "@/engines/nav";
import { useStore } from "@/store";
// @ts-ignore plain-JS engine
import { knownLiftToE1RM } from "@/engines/wre";

export default function ExerciseDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const entry = EXERCISE_LIBRARY[slug ?? ""];
  const [tab, setTab] = useState<"instructions" | "target" | "equipment">("instructions");
  const recalibrateExercise = useStore((s) => s.recalibrateExercise);
  const [recalOpen, setRecalOpen] = useState(false);
  const [weight, setWeight] = useState(40);
  const [reps, setReps] = useState(5);
  const [rir, setRir] = useState(1);

  if (!entry) {
    return (
      <Screen>
        <AppText variant="title" style={{ marginTop: space(10) }}>
          Exercise not found
        </AppText>
      </Screen>
    );
  }

  const primary = (entry.primaryMuscles ?? []) as Muscle[];
  const secondary = (entry.secondaryMuscles ?? []) as Muscle[];
  const group = primary[0] ? MUSCLE_GROUP[primary[0]] : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ExerciseVideoHeader
        slug={slug ?? ""}
        videoUrl={entry.videoUrl}
        heightRatio={0.36}
        overlay={
          <Pressable onPress={goBack} style={styles.close}>
            <Ionicons name="close" size={20} color={colors.ink} />
          </Pressable>
        }
      />

      <ScrollView
        style={{ flex: 1, marginTop: -space(5) }}
        contentContainerStyle={{ padding: space(5), paddingBottom: space(12) }}
        showsVerticalScrollIndicator={false}
      >
        <AppText variant="title" style={{ marginBottom: space(1) }}>
          {entry.name}
        </AppText>
        {(group || primary.length > 0) && (
          <AppText variant="caption" tone="ink2" style={{ marginBottom: space(4) }}>
            {group && (
              <>
                <AppText variant="caption" tone="accent" style={{ textTransform: "uppercase", letterSpacing: 0.4 }}>
                  {GROUP_LABELS[group]}
                </AppText>
                {primary.length > 0 ? " · " : ""}
              </>
            )}
            {primary.slice(0, 2).join(" · ")}
          </AppText>
        )}

        <Segmented
          options={[
            { value: "instructions", label: "Instructions" },
            { value: "target", label: "Target" },
            { value: "equipment", label: "Equipment" },
          ]}
          value={tab}
          onChange={setTab}
        />

        <Animated.View key={tab} entering={FadeIn.duration(150)} style={{ marginTop: space(4) }}>
          {tab === "instructions" && (
            <View style={{ gap: space(3) }}>
              {(entry.instructions?.length ? entry.instructions : ["No written instructions for this movement — follow the video."]).map(
                (line, i) => (
                  <View key={i} style={{ flexDirection: "row", gap: space(3) }}>
                    <View style={styles.stepNo}>
                      <AppText variant="micro" tone="ink2">
                        {i + 1}
                      </AppText>
                    </View>
                    <AppText variant="body" tone="ink2" style={{ flex: 1 }}>
                      {line}
                    </AppText>
                  </View>
                )
              )}
            </View>
          )}

          {tab === "target" && (
            <View style={{ gap: space(5) }}>
              <View>
                <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
                  Primary
                </AppText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
                  {primary.length ? primary.map((m) => <Chip key={m} label={m} active />) : <Chip label="Cardio / full body" />}
                </View>
              </View>
              {secondary.length > 0 && (
                <View>
                  <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
                    Also works
                  </AppText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
                    {secondary.map((m) => (
                      <Chip key={m} label={m} />
                    ))}
                  </View>
                </View>
              )}
              {group && (
                <AppText variant="caption" tone="ink3">
                  Counts toward your {GROUP_LABELS[group]} weekly set target.
                </AppText>
              )}
            </View>
          )}

          {tab === "equipment" && (
            <View style={{ gap: space(2) }}>
              {(entry.equipment?.length ? entry.equipment : ["No equipment — bodyweight"]).map((e) => (
                <View key={e} style={styles.equipRow}>
                  <Ionicons name="ellipse" size={6} color={colors.ink3} />
                  <AppText variant="body" tone="ink2">
                    {e}
                  </AppText>
                </View>
              ))}
            </View>
          )}
        </Animated.View>
        <View style={{ marginTop: space(6) }}>
          <Button label="Recalibrate this lift" kind="outline" onPress={() => setRecalOpen(true)} />
        </View>
      </ScrollView>
      <Sheet visible={recalOpen} onClose={() => setRecalOpen(false)} title="Recalibrate lift">
        <View style={{ paddingBottom: space(4), gap: space(3) }}>
          <AppText variant="caption" tone="ink2">
            Enter a recent hard set for {entry.name}. This updates RM and training max used by the engine.
          </AppText>
          <View style={styles.metricRow}>
            <AppText variant="bodyMedium">Weight (kg)</AppText>
            <View style={styles.metricCtrls}>
              <Pressable style={styles.stepBtn} onPress={() => setWeight(Math.max(5, weight - 2.5))}>
                <AppText variant="body">−</AppText>
              </Pressable>
              <AppText variant="heading">{weight}</AppText>
              <Pressable style={styles.stepBtn} onPress={() => setWeight(Math.min(400, weight + 2.5))}>
                <AppText variant="body">+</AppText>
              </Pressable>
            </View>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="bodyMedium">Reps</AppText>
            <View style={styles.metricCtrls}>
              <Pressable style={styles.stepBtn} onPress={() => setReps(Math.max(1, reps - 1))}>
                <AppText variant="body">−</AppText>
              </Pressable>
              <AppText variant="heading">{reps}</AppText>
              <Pressable style={styles.stepBtn} onPress={() => setReps(Math.min(12, reps + 1))}>
                <AppText variant="body">+</AppText>
              </Pressable>
            </View>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="bodyMedium">RIR</AppText>
            <View style={styles.metricCtrls}>
              <Pressable style={styles.stepBtn} onPress={() => setRir(Math.max(0, rir - 1))}>
                <AppText variant="body">−</AppText>
              </Pressable>
              <AppText variant="heading">{rir}</AppText>
              <Pressable style={styles.stepBtn} onPress={() => setRir(Math.min(4, rir + 1))}>
                <AppText variant="body">+</AppText>
              </Pressable>
            </View>
          </View>
          {(() => {
            const res = knownLiftToE1RM({ slug: slug ?? "", weight, unit: "kg", reps, rir });
            if (!res.ok) return <AppText variant="caption" tone="accent">{res.reason}</AppText>;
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
              const ok = recalibrateExercise(slug ?? "", weight, reps, rir);
              if (ok) setRecalOpen(false);
            }}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  close: {
    position: "absolute",
    top: Platform.OS === "ios" ? space(4) : space(6),
    right: space(4),
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  equipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
    paddingVertical: space(2),
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  metricCtrls: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(2),
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
