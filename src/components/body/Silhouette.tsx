/**
 * Silhouette renderer (Appendix A).
 *
 * Renders the extracted SVG path data (src/data/silhouettes/*.json) with
 * react-native-svg. Fills are driven entirely from app state via a per-pathId
 * color map — the files' embedded CSS classes are ignored by design.
 */
import { memo, useMemo } from "react";
import Svg, { Path } from "react-native-svg";
import { colors } from "@/theme";

export type View_ = "front" | "back";
export type Gender = "male" | "female";

interface SilhouetteData {
  viewBox: string;
  paths: { id: string; d: string; fillRule?: string }[];
}

const DATA: Record<Gender, Record<View_, SilhouetteData>> = {
  male: {
    front: require("../../data/silhouettes/male-front.json"),
    back: require("../../data/silhouettes/male-back.json"),
  },
  female: {
    front: require("../../data/silhouettes/female-front.json"),
    back: require("../../data/silhouettes/female-back.json"),
  },
};

/** Background (non-muscle) path ids per view. */
export const BACKGROUND_IDS: Record<View_, string[]> = {
  front: ["body-bg", "neck"],
  back: ["body-fill", "non-involved-parts"],
};

export function listPathIds(gender: Gender, view: View_): string[] {
  return DATA[gender][view].paths.map((p) => p.id);
}

/** Base palette: all muscles one color, body background another. */
export function baseColorMap(gender: Gender, view: View_): Record<string, string> {
  const map: Record<string, string> = {};
  for (const p of DATA[gender][view].paths) {
    map[p.id] = BACKGROUND_IDS[view].includes(p.id) ? colors.bodyBg : colors.muscleBase;
  }
  return map;
}

export const Silhouette = memo(function Silhouette({
  gender,
  view,
  colorMap,
  width,
  height,
  onRegionPress,
}: {
  gender: Gender;
  view: View_;
  /** pathId → fill; missing ids fall back to the base palette. */
  colorMap?: Record<string, string>;
  width: number;
  height: number;
  onRegionPress?: (pathId: string) => void;
}) {
  const data = DATA[gender][view];
  const base = useMemo(() => baseColorMap(gender, view), [gender, view]);

  return (
    <Svg width={width} height={height} viewBox={data.viewBox}>
      {data.paths.map((p) => {
        const isBg = BACKGROUND_IDS[view].includes(p.id);
        return (
          <Path
            key={p.id}
            d={p.d}
            fill={colorMap?.[p.id] ?? base[p.id]}
            fillRule={(p.fillRule as any) ?? "nonzero"}
            stroke={colors.bg}
            strokeWidth={isBg ? 0 : 0.75}
            strokeLinejoin="round"
            onPress={!isBg && onRegionPress ? () => onRegionPress(p.id) : undefined}
          />
        );
      })}
    </Svg>
  );
});
