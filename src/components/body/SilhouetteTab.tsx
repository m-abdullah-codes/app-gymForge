import { useMemo, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Polyline } from "react-native-svg";
import { AppText } from "@/components/ui/AppText";
import { Card, Chip } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { colors, radius, space } from "@/theme";
import { useStore } from "@/store";
import {
  BUCKET_TIERS,
  e1rmSeries,
  muscleVolumes,
  recoveryFor,
  topExercisesFor,
  volumeBucket,
} from "@/engines/body-metrics";
import { MUSCLE_REGIONS, muscleForRegion, type Muscle } from "@/engines/muscles";
import { Silhouette, baseColorMap, type View_ } from "./Silhouette";

type Mode = "trained" | "recovery";

const TRAINED_TIER_COLORS = [
  colors.heat[0],
  colors.heat[2],
  colors.heat[3],
  colors.heat[4],
  colors.heat[5],
] as const;

const RECOVERY_LEGEND = [
  { key: "fresh" as const, label: "Ready", desc: "85%+ recovered" },
  { key: "recovering" as const, label: "Restoring", desc: "40–84% recovered" },
  { key: "fatigued" as const, label: "Depleted", desc: "under 40% — needs rest" },
  { key: "untrained" as const, label: "Inactive", desc: "no hard work in 7+ days" },
];

function Sparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const w = 120;
  const h = 32;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / Math.max(max - min, 1)) * (h - 4) - 2}`)
    .join(" ");
  return (
    <Svg width={w} height={h}>
      <Polyline points={pts} fill="none" stroke={colors.ink} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function LegendSwatch({ color, highlight }: { color: string; highlight?: boolean }) {
  return (
    <View
      style={{
        width: 14,
        height: 14,
        borderRadius: 4,
        backgroundColor: color,
        borderWidth: 1,
        borderColor: highlight ? colors.ink : colors.line,
      }}
    />
  );
}

function TrainingLegend() {
  return (
    <View style={{ gap: space(3) }}>
      <View>
        <AppText variant="captionMedium" tone="ink">
          Training volume
        </AppText>
        <AppText variant="micro" tone="ink3" style={{ marginTop: 2 }}>
          Sets per muscle · last 7 days
        </AppText>
      </View>

      {/* Continuous scale bar */}
      <View style={{ flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden" }}>
        {colors.heat.map((c, i) => (
          <View key={i} style={{ flex: 1, backgroundColor: c }} />
        ))}
      </View>

      {/* Tier labels */}
      <View style={{ gap: space(2) }}>
        {BUCKET_TIERS.map((tier, i) => (
          <View key={tier.label} style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
            <LegendSwatch color={TRAINED_TIER_COLORS[i]} highlight={tier.label === "Optimal"} />
            <View style={{ flex: 1, flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <AppText variant="caption" tone={tier.label === "High" ? "accent" : "ink2"}>
                {tier.label}
              </AppText>
              <AppText variant="micro" tone="ink3">
                {tier.range}
              </AppText>
            </View>
          </View>
        ))}
      </View>

      <View
        style={{
          paddingTop: space(2),
          borderTopWidth: 1,
          borderTopColor: colors.line,
        }}
      >
        <AppText variant="micro" tone="ink3">
          Research-backed growth band is 10–20 sets per muscle per week. Darker shading means more volume.
        </AppText>
      </View>
    </View>
  );
}

function RecoveryLegend() {
  return (
    <View style={{ gap: space(3) }}>
      <View>
        <AppText variant="captionMedium" tone="ink">
          Recovery status
        </AppText>
        <AppText variant="micro" tone="ink3" style={{ marginTop: 2 }}>
          Estimated from your last hard session
        </AppText>
      </View>

      <View style={{ gap: space(2.5) }}>
        {RECOVERY_LEGEND.map((item) => (
          <View key={item.key} style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
            <LegendSwatch color={colors.recovery[item.key]} />
            <View style={{ flex: 1 }}>
              <AppText variant="caption" tone="ink2">
                {item.label}
              </AppText>
              <AppText variant="micro" tone="ink3">
                {item.desc}
              </AppText>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function SilhouetteTab() {
  const { width } = useWindowDimensions();
  const sessions = useStore((s) => s.sessions);
  const answers = useStore((s) => s.answers);
  const [mode, setMode] = useState<Mode>("trained");
  const [view, setView] = useState<View_>("front");
  const [picked, setPicked] = useState<Muscle | null>(null);

  const gender = answers?.gender ?? "male";
  const age = answers?.age ?? 30;

  const volumes = useMemo(() => muscleVolumes(sessions), [sessions]);

  const maps = useMemo(() => {
    const front = baseColorMap(gender, "front");
    const back = baseColorMap(gender, "back");
    for (const [muscle, regions] of Object.entries(MUSCLE_REGIONS)) {
      const mv = volumes[muscle as Muscle];
      let fill: string;
      if (mode === "trained") {
        fill = colors.heat[volumeBucket(mv.sets)];
      } else {
        fill = colors.recovery[recoveryFor(muscle as Muscle, mv, age).state];
      }
      for (const id of regions.front) front[id] = fill;
      for (const id of regions.back) back[id] = fill;
    }
    return { front, back };
  }, [gender, volumes, mode, age]);

  const figW = Math.min(width * 0.62, 280);
  const figH = figW * 1.42;

  const onPress = (v: View_) => (pathId: string) => {
    const m = muscleForRegion(v, pathId);
    if (m) setPicked(m);
  };

  const pickedInfo = useMemo(() => {
    if (!picked) return null;
    const mv = volumes[picked];
    const rec = recoveryFor(picked, mv, age);
    const top = topExercisesFor(picked, sessions);
    const spark = top[0] ? e1rmSeries(top[0].slug, sessions).map((p) => p.e1rm) : [];
    return { mv, rec, top, spark };
  }, [picked, volumes, sessions, age]);

  return (
    <View>
      <Segmented
        options={[
          { value: "trained", label: "Training volume" },
          { value: "recovery", label: "Recovery" },
        ]}
        value={mode}
        onChange={setMode}
      />

      {/* Figure */}
      <Card
        flat
        style={{
          marginTop: space(5),
          alignItems: "center",
          paddingVertical: space(5),
          paddingHorizontal: space(4),
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.line,
        }}
      >
        <Animated.View key={view} entering={FadeIn.duration(180)} style={{ alignItems: "center" }}>
          <Silhouette
            gender={gender}
            view={view}
            colorMap={view === "front" ? maps.front : maps.back}
            width={figW}
            height={figH}
            onRegionPress={onPress(view)}
          />
        </Animated.View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: space(2), marginTop: space(3) }}>
          <View style={{ flexDirection: "row", backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, padding: 2 }}>
            {(["front", "back"] as const).map((v) => {
              const active = view === v;
              return (
                <Pressable
                  key={v}
                  onPress={() => setView(v)}
                  style={{
                    paddingHorizontal: space(3),
                    paddingVertical: space(1.5),
                    borderRadius: radius.sm - 2,
                    backgroundColor: active ? colors.bg : "transparent",
                  }}
                >
                  <AppText variant="micro" tone={active ? "ink" : "ink3"}>
                    {v === "front" ? "Front" : "Back"}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <AppText variant="micro" tone="ink3">
            Tap a muscle for details
          </AppText>
        </View>
      </Card>

      {/* Legend */}
      <Card flat style={{ marginTop: space(4) }}>
        {mode === "trained" ? <TrainingLegend /> : <RecoveryLegend />}
      </Card>

      {/* Region detail */}
      <Sheet visible={picked !== null} onClose={() => setPicked(null)} title={picked ?? ""}>
        {picked && pickedInfo && (
          <View style={{ paddingBottom: space(6), gap: space(4) }}>
            <View style={{ flexDirection: "row", gap: space(2), flexWrap: "wrap" }}>
              <Chip
                label={
                  pickedInfo.mv.lastTrainedAt
                    ? `Last trained ${Math.round((Date.now() - pickedInfo.mv.lastTrainedAt) / 86400000)}d ago`
                    : "Not trained yet"
                }
              />
              <Chip label={`${pickedInfo.mv.sets} sets this week`} />
            </View>

            <View>
              <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(1) }}>
                Weekly volume vs science band
              </AppText>
              <AppText variant="body" tone="ink2">
                {pickedInfo.mv.sets} fractional sets ·{" "}
                {pickedInfo.mv.sets >= 12.5 && pickedInfo.mv.sets < 20
                  ? "in the optimal 12.5–19 band"
                  : pickedInfo.mv.sets >= 20
                    ? "above 20 — consider easing off"
                    : "below the 10–20 growth band"}
              </AppText>
            </View>

            <View>
              <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(1) }}>
                Recovery
              </AppText>
              <AppText variant="body" tone="ink2">
                {pickedInfo.rec.state === "untrained"
                  ? "No recent hard work — fully fresh."
                  : `${pickedInfo.rec.pct}% recovered · ${
                      pickedInfo.rec.state === "fresh"
                        ? "ready to train"
                        : `fresh in ~${Math.ceil(pickedInfo.rec.etaHours)}h`
                    }`}
              </AppText>
            </View>

            {pickedInfo.top.length > 0 && (
              <View>
                <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
                  Your top movements
                </AppText>
                {pickedInfo.top.map((t) => (
                  <View key={t.slug} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: space(1) }}>
                    <AppText variant="body" tone="ink2">
                      {t.name}
                    </AppText>
                    <AppText variant="caption" tone="ink3">
                      {t.sets} sets
                    </AppText>
                  </View>
                ))}
              </View>
            )}

            {pickedInfo.spark.length >= 2 && (
              <View>
                <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
                  {pickedInfo.top[0].name} · e1RM trend
                </AppText>
                <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space(3) }}>
                  <Sparkline data={pickedInfo.spark} />
                  <AppText variant="caption" tone="ink2">
                    {Math.round(pickedInfo.spark[pickedInfo.spark.length - 1])} kg
                  </AppText>
                </View>
              </View>
            )}
          </View>
        )}
      </Sheet>
    </View>
  );
}
