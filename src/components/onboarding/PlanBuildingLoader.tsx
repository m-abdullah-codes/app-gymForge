import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { BrandLogo } from "@/components/BrandLogo";
import { AppText } from "@/components/ui/AppText";
import { colors, space } from "@/theme";

const STEPS = [
  "Reading your profile",
  "Matching training split",
  "Building nutrition targets",
  "Finalizing your plan",
] as const;

const STEP_MS = 650;
const LOGO_SIZE = 72;
const RING_SIZE = LOGO_SIZE + 28;
const STROKE = 3;

export function PlanBuildingLoader({ onComplete }: { onComplete: () => void }) {
  const [checked, setChecked] = useState(0);
  const rotation = useSharedValue(0);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    rotation.value = withRepeat(withTiming(360, { duration: 1000, easing: Easing.linear }), -1, false);

    const timers = STEPS.map((_, i) => setTimeout(() => setChecked(i + 1), STEP_MS * (i + 1)));
    const done = setTimeout(() => onCompleteRef.current(), STEP_MS * (STEPS.length + 1));

    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(done);
    };
  }, [rotation]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const r = (RING_SIZE - STROKE) / 2;
  const circumference = 2 * Math.PI * r;
  const arc = circumference * 0.28;

  return (
    <View style={styles.root}>
      <View style={styles.logoWrap}>
        <Svg width={RING_SIZE} height={RING_SIZE} style={styles.track}>
          <Circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={r}
            stroke={colors.surfaceAlt}
            strokeWidth={STROKE}
            fill="none"
          />
        </Svg>
        <Animated.View style={[styles.spinner, spinStyle]}>
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={r}
              stroke={colors.accent}
              strokeWidth={STROKE}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${arc} ${circumference}`}
            />
          </Svg>
        </Animated.View>
        <BrandLogo size={LOGO_SIZE} round={16} pad={8} />
      </View>

      <View style={styles.steps}>
        {STEPS.map((label, i) => {
          const done = i < checked;
          return (
            <View key={label} style={styles.step}>
              <View style={[styles.tick, done && styles.tickDone]}>
                {done ? <Ionicons name="checkmark" size={12} color={colors.onAccent} /> : null}
              </View>
              <AppText variant="body" tone={done ? "ink" : "ink3"}>
                {label}
              </AppText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingBottom: space(16),
    gap: space(10),
  },
  logoWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    position: "absolute",
  },
  spinner: {
    position: "absolute",
  },
  steps: {
    width: "100%",
    maxWidth: 280,
    gap: space(3),
  },
  step: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
  },
  tick: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
  },
  tickDone: {
    borderColor: colors.ink,
    backgroundColor: colors.ink,
  },
});
