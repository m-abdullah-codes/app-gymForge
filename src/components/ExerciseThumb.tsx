import { View } from "react-native";
import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { colors, radius } from "@/theme";
import { thumbSource } from "@/media/thumbnails";

/** Tiny neutral dumbbell mark when no bundled frame exists for a slug. */
function DumbbellMark({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"
        stroke={colors.ink3}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** First-frame thumbnail beside every exercise row — bundled, instant, offline. */
export function ExerciseThumb({
  slug,
  size = 68,
  round = radius.md,
  tall = true,
}: {
  slug: string;
  size?: number;
  round?: number;
  /** Slightly taller than wide for a more natural exercise frame. */
  tall?: boolean;
}) {
  const source = thumbSource(slug);
  const w = size;
  const h = tall ? Math.round(size * 1.15) : size;

  return (
    <View
      style={{
        width: w,
        height: h,
        borderRadius: round,
        backgroundColor: colors.surfaceAlt,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {source ? (
        <Image source={source} style={{ width: w, height: h }} contentFit="cover" />
      ) : (
        <DumbbellMark size={Math.max(18, size * 0.36)} />
      )}
    </View>
  );
}
