import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { formatSlashed } from "@/engines/dates";
import { uiImageSource } from "@/media/ui-images";
import { colors, radius } from "@/theme";

/** Card proportions — width follows the screen; height is derived from aspect ratio. */
const CARD_ASPECT = 1.586;

/**
 * Member name on the card back — all text tuning in one place.
 *
 * offsetX / offsetY — position of the first letter, relative to card center.
 * maxWidth — room for the name to grow right before truncation.
 * fontSize / lineHeight / letterSpacing / fontWeight — name appearance.
 */
export const CARD_NAME_LAYOUT = {
  offsetX: -95,
  offsetY: 54,
  maxWidth: 200,
  fontSize: 12,
  lineHeight: 22,
  letterSpacing: 0.8,
  fontWeight: "600" as const,
  color: colors.bg,
} as const;

/** Valid-through line — sits below the name on the card back. */
export const CARD_VALID_LAYOUT = {
  gap: 4,
  fontSize: 9,
  lineHeight: 12,
  letterSpacing: 0.5,
  fontWeight: "500" as const,
  color: colors.bg,
} as const;

export function MembershipCard({ name, validThroughISO }: { name?: string; validThroughISO?: string }) {
  const flipped = useSharedValue(0);

  const toggle = () => {
    flipped.value = withTiming(flipped.value === 0 ? 1 : 0, { duration: 420 });
  };

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${interpolate(flipped.value, [0, 1], [0, 180])}deg` }],
    opacity: interpolate(flipped.value, [0, 0.48, 0.52, 1], [1, 1, 0, 0]),
  }));

  const backStyle = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${interpolate(flipped.value, [0, 1], [180, 360])}deg` }],
    opacity: interpolate(flipped.value, [0, 0.48, 0.52, 1], [0, 0, 1, 1]),
  }));

  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel="Flip membership card"
      style={({ pressed }) => [styles.shell, pressed && { opacity: 0.94 }]}
    >
      <View style={styles.flipper}>
        <Animated.View style={[styles.face, frontStyle]} pointerEvents="none">
          <Image source={uiImageSource("card-front")} style={StyleSheet.absoluteFill} contentFit="cover" />
        </Animated.View>

        <Animated.View style={[styles.face, styles.backFace, backStyle]} pointerEvents="none">
          <Image source={uiImageSource("card-back")} style={StyleSheet.absoluteFill} contentFit="cover" />
          {(name || validThroughISO) ? (
            <View style={styles.textBlock}>
              {name ? (
                <AppText
                  numberOfLines={1}
                  style={{
                    maxWidth: CARD_NAME_LAYOUT.maxWidth,
                    fontSize: CARD_NAME_LAYOUT.fontSize,
                    lineHeight: CARD_NAME_LAYOUT.lineHeight,
                    letterSpacing: CARD_NAME_LAYOUT.letterSpacing,
                    fontWeight: CARD_NAME_LAYOUT.fontWeight,
                    color: CARD_NAME_LAYOUT.color,
                    textAlign: "left",
                  }}
                >
                  {name}
                </AppText>
              ) : null}
              {validThroughISO ? (
                <AppText
                  numberOfLines={1}
                  style={{
                    marginTop: name ? CARD_VALID_LAYOUT.gap : 0,
                    maxWidth: CARD_NAME_LAYOUT.maxWidth,
                    fontSize: CARD_VALID_LAYOUT.fontSize,
                    lineHeight: CARD_VALID_LAYOUT.lineHeight,
                    letterSpacing: CARD_VALID_LAYOUT.letterSpacing,
                    fontWeight: CARD_VALID_LAYOUT.fontWeight,
                    color: CARD_VALID_LAYOUT.color,
                    textAlign: "left",
                  }}
                >
                  {`Valid thru: ${formatSlashed(validThroughISO)}`}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    width: "100%",
    borderRadius: radius.xl,
    backgroundColor: "transparent",
    overflow: "hidden",
  },
  flipper: {
    width: "100%",
    aspectRatio: CARD_ASPECT,
    borderRadius: radius.xl,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  face: {
    ...StyleSheet.absoluteFill,
    backfaceVisibility: "hidden",
    borderRadius: radius.xl,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  backFace: {
    transform: [{ rotateY: "180deg" }],
  },
  textBlock: {
    position: "absolute",
    left: "50%",
    top: "50%",
    marginLeft: CARD_NAME_LAYOUT.offsetX,
    marginTop: CARD_NAME_LAYOUT.offsetY,
    alignItems: "flex-start",
  },
});
