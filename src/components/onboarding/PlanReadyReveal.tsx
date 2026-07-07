import { type ReactNode, useCallback, useEffect, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { Chip } from "@/components/ui/primitives";
import { colors, space } from "@/theme";

const EASE_OUT = Easing.bezier(0.32, 0.72, 0, 1);

const BADGE_MS = 520;
const EYEBROW_DELAY = 200;
const NAME_DELAY = 360;
const HOLD_MS = 720;
const MOVE_MS = 680;
const DETAILS_MS = 420;

type PlanReadyRevealProps = {
  planName: string;
  subtitle: string;
  chips: string[];
  onRevealComplete?: () => void;
  children: ReactNode;
};

export function PlanReadyReveal({ planName, subtitle, chips, onRevealComplete, children }: PlanReadyRevealProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [coreHeight, setCoreHeight] = useState(0);
  const [contentReady, setContentReady] = useState(false);

  const translateY = useSharedValue(0);
  const badgeScale = useSharedValue(0.4);
  const badgeOpacity = useSharedValue(0);
  const eyebrowOpacity = useSharedValue(0);
  const eyebrowY = useSharedValue(8);
  const nameOpacity = useSharedValue(0);
  const nameY = useSharedValue(10);
  const detailsOpacity = useSharedValue(0);
  const detailsY = useSharedValue(12);

  const finishReveal = useCallback(() => {
    setContentReady(true);
    onRevealComplete?.();
  }, [onRevealComplete]);

  useEffect(() => {
    badgeOpacity.value = withTiming(1, { duration: BADGE_MS, easing: EASE_OUT });
    badgeScale.value = withSpring(1, { damping: 16, stiffness: 220, mass: 0.85 });

    eyebrowOpacity.value = withDelay(EYEBROW_DELAY, withTiming(1, { duration: 380, easing: EASE_OUT }));
    eyebrowY.value = withDelay(EYEBROW_DELAY, withTiming(0, { duration: 420, easing: EASE_OUT }));

    nameOpacity.value = withDelay(NAME_DELAY, withTiming(1, { duration: 420, easing: EASE_OUT }));
    nameY.value = withDelay(NAME_DELAY, withTiming(0, { duration: 460, easing: EASE_OUT }));
  }, [badgeOpacity, badgeScale, eyebrowOpacity, eyebrowY, nameOpacity, nameY]);

  useEffect(() => {
    if (coreHeight <= 0) return;

    const contentMid = insets.top + (windowHeight - insets.top) * 0.46;
    const finalTop = space(10);
    const startOffset = contentMid - finalTop - coreHeight / 2;

    translateY.value = startOffset;

    const moveAt = EYEBROW_DELAY + NAME_DELAY + HOLD_MS;
    translateY.value = withDelay(
      moveAt,
      withTiming(0, { duration: MOVE_MS, easing: EASE_OUT }, (done) => {
        if (done) runOnJS(finishReveal)();
      }),
    );

    detailsOpacity.value = withDelay(moveAt + MOVE_MS - 80, withTiming(1, { duration: DETAILS_MS, easing: EASE_OUT }));
    detailsY.value = withDelay(moveAt + MOVE_MS - 80, withTiming(0, { duration: DETAILS_MS, easing: EASE_OUT }));
  }, [coreHeight, detailsOpacity, detailsY, finishReveal, insets.top, translateY, windowHeight]);

  const coreStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));

  const eyebrowStyle = useAnimatedStyle(() => ({
    opacity: eyebrowOpacity.value,
    transform: [{ translateY: eyebrowY.value }],
  }));

  const nameStyle = useAnimatedStyle(() => ({
    opacity: nameOpacity.value,
    transform: [{ translateY: nameY.value }],
  }));

  const detailsStyle = useAnimatedStyle(() => ({
    opacity: detailsOpacity.value,
    transform: [{ translateY: detailsY.value }],
  }));

  return (
    <>
      <Animated.View style={[styles.core, coreStyle]}>
        <View
          style={styles.coreInner}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0 && h !== coreHeight) setCoreHeight(h);
          }}
        >
          <Animated.View style={[styles.badge, badgeStyle]}>
            <Ionicons name="checkmark" size={22} color={colors.onAccent} />
          </Animated.View>
          <Animated.View style={eyebrowStyle}>
            <AppText variant="micro" tone="accent" style={styles.eyebrow}>
              Your plan is ready
            </AppText>
          </Animated.View>
          <Animated.View style={[styles.nameRow, nameStyle]}>
            <AppText variant="micro" tone="ink3">
              Plan name
            </AppText>
            <View style={styles.nameSep} />
            <AppText variant="display" style={styles.planName}>
              {planName}
            </AppText>
          </Animated.View>
        </View>
      </Animated.View>

      <Animated.View style={[styles.details, detailsStyle]}>
        {subtitle ? (
          <AppText variant="body" tone="ink2" style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
        <View style={styles.chips}>
          {chips.map((label) => (
            <Chip key={label} label={label} />
          ))}
        </View>
      </Animated.View>

      {contentReady ? children : null}
    </>
  );
}

const styles = StyleSheet.create({
  core: {
    marginTop: space(10),
    alignItems: "center",
  },
  coreInner: {
    alignItems: "center",
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    textTransform: "uppercase",
    marginTop: space(4),
    textAlign: "center",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: space(2),
    marginTop: space(2),
    paddingHorizontal: space(2),
  },
  nameSep: {
    width: StyleSheet.hairlineWidth,
    height: 14,
    backgroundColor: colors.line,
  },
  planName: {
    textAlign: "center",
  },
  details: {
    alignItems: "center",
    width: "100%",
  },
  subtitle: {
    marginTop: space(1),
    textAlign: "center",
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space(2),
    marginTop: space(4),
  },
});
