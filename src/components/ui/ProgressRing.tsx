import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { colors } from "@/theme";
import { AppText } from "./AppText";

export function ProgressRing({
  size = 92,
  strokeWidth = 8,
  progress, // 0–1
  color = colors.ink,
  track = colors.surfaceAlt,
  centerTop,
  centerBottom,
}: {
  size?: number;
  strokeWidth?: number;
  progress: number;
  color?: string;
  track?: string;
  centerTop?: string;
  centerBottom?: string;
}) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={strokeWidth} fill="none" />
        {p > 0 && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={strokeWidth}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c}`}
            strokeDashoffset={c * (1 - p)}
          />
        )}
      </Svg>
      {centerTop !== undefined && (
        <AppText variant="stat" style={{ fontSize: size * 0.24, lineHeight: size * 0.28 }}>
          {centerTop}
        </AppText>
      )}
      {centerBottom !== undefined && (
        <AppText variant="micro" tone="ink3">
          {centerBottom}
        </AppText>
      )}
    </View>
  );
}
