import { type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "@/components/ui/AppText";
import { Row } from "@/components/ui/primitives";
import { ExerciseThumb } from "@/components/ExerciseThumb";
import { colors, radius, space } from "@/theme";
import type { PrescribedSet } from "@/engines/types";
import type { ActiveExercise, ActiveSet } from "@/store/types";

export function activeSetLabel(st: ActiveSet, setIdx: number, allSets: ActiveSet[]): string {
  if (st.isWarmup) return "Warm-up";
  if (st.isLeadIn) return "Lead-in";
  if (st.isBackoff) return "Back-off";
  const n = allSets.slice(0, setIdx + 1).filter((s) => !s.isWarmup).length;
  return st.isPR ? `Set ${n} · PR` : `Set ${n}`;
}

export function formatActiveSetLine(st: ActiveSet, setIdx: number, ex: ActiveExercise, units: string): string {
  const label = activeSetLabel(st, setIdx, ex.sets);
  if (ex.loadMode === "duration") return `${label} · ${st.repsText}`;
  const repsPart = st.reps ?? st.repsText;
  const weightPart = st.weightKg !== null ? ` · ${formatWeight(st.weightKg, units)}` : "";
  return `${label} · ${repsPart} reps${weightPart}`;
}

export function formatWeight(w: number | null, units: string, unilateral = false): string {
  if (w === null) return "";
  if (w === 0) return "BW";
  return `${w} ${units}${unilateral ? "/side" : ""}`;
}

function workSets(sets: PrescribedSet[]) {
  return sets.filter((s) => !s.isWarmup);
}

/** "4 × 8-12 · 42.5 kg" from an exercise's prescribed sets. */
export function summarizeSets(sets: PrescribedSet[], units: string): string {
  const work = workSets(sets);
  if (!work.length) return "";
  const meta = summarizeSetMeta(work, units);
  if (meta.kind === "duration") return meta.detail;
  return `${meta.setCount} × ${meta.detail}`;
}

/** Split prescription into a set count and a lighter detail line for compact rows. */
export function summarizeSetParts(
  sets: PrescribedSet[],
  units: string
): { setCount: number; detail: string } | null {
  const work = workSets(sets);
  if (!work.length) return null;
  const meta = summarizeSetMeta(work, units);
  return { setCount: meta.setCount, detail: meta.detail };
}

function summarizeSetMeta(work: PrescribedSet[], units: string) {
  const first = work[0];
  if (first.loadMode === "duration") {
    return { kind: "duration" as const, setCount: work.length, detail: first.repsText };
  }
  const reps = [...new Set(work.map((s) => s.repsText))];
  const repsPart = reps.length === 1 ? reps[0] : work.map((s) => s.repsText).join(" / ");
  const weights = [...new Set(work.map((s) => s.weightDisplay))];
  const unit = first.unit ?? units;
  const top = Math.max(...work.map((s) => s.weightDisplay ?? 0));
  const weightPart =
    first.weightDisplay === null
      ? ""
      : first.weightDisplay === 0
        ? "bodyweight"
        : weights.length === 1
          ? `${weights[0]} ${unit}`
          : `up to ${top} ${unit}`;
  const detail = weightPart ? `${repsPart} · ${weightPart}` : repsPart;
  return { kind: "reps" as const, setCount: work.length, detail };
}

export function ExerciseRow({
  slug,
  name,
  detail,
  setCount,
  onPress,
  showHelp = true,
  compact = false,
  trailing,
}: {
  slug: string;
  name: string;
  detail?: string;
  setCount?: number;
  onPress?: () => void;
  showHelp?: boolean;
  compact?: boolean;
  trailing?: ReactNode;
}) {
  const open = () => router.push({ pathname: "/exercise/[slug]", params: { slug } });
  return (
    <Row onPress={onPress ?? open} style={compact ? { paddingVertical: space(2.5) } : undefined}>
      <ExerciseThumb slug={slug} size={compact ? 52 : 68} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
          <AppText variant="bodyMedium" numberOfLines={1} style={{ flex: 1 }}>
            {name}
          </AppText>
          {compact && setCount ? (
            <View
              style={{
                paddingHorizontal: space(2),
                paddingVertical: 2,
                borderRadius: radius.full,
                backgroundColor: colors.surfaceAlt,
              }}
            >
              <AppText variant="micro" tone="ink2">
                {setCount} {setCount === 1 ? "set" : "sets"}
              </AppText>
            </View>
          ) : null}
        </View>
        {detail ? (
          <AppText variant="caption" tone="ink3" style={{ marginTop: 2 }} numberOfLines={1}>
            {detail}
          </AppText>
        ) : null}
      </View>
      {trailing ??
        (showHelp && !compact ? (
          <Ionicons
            name="help-circle-outline"
            size={22}
            color={colors.ink3}
            onPress={open}
            suppressHighlighting
            style={{ padding: space(1) }}
          />
        ) : null)}
    </Row>
  );
}
