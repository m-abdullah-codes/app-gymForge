import { type ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, FadeIn, FadeOut, Keyframe } from "react-native-reanimated";
import { colors, radius, shadow, space } from "@/theme";
import { AppText } from "./AppText";

/** iOS-style deceleration — no overshoot, reads calm and intentional. */
const EASE_OUT = Easing.bezier(0.32, 0.72, 0, 1);
const EASE_IN = Easing.bezier(0.4, 0, 1, 1);

const backdropEnter = FadeIn.duration(180).easing(Easing.out(Easing.quad));
const backdropExit = FadeOut.duration(160).easing(Easing.in(Easing.quad));

/** Short upward nudge from below — not a full-screen travel. */
const sheetEnter = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 20 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: EASE_OUT },
}).duration(240);

const sheetExit = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }] },
  100: { opacity: 0, transform: [{ translateY: 12 }], easing: EASE_IN },
}).duration(200);

const sheetExitMs = 200;
const dialogExitMs = 160;

/** Bottom sheet on a plain RN Modal — no extra native deps, fast everywhere. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  maxHeightPct = 0.82,
  scrollable = true,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  maxHeightPct?: number;
  scrollable?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), sheetExitMs);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      {visible ? (
        <Animated.View entering={backdropEnter} exiting={backdropExit} style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View
            entering={sheetEnter}
            exiting={sheetExit}
            style={[styles.sheet, shadow.sheet, { paddingBottom: insets.bottom + space(4), maxHeight: `${maxHeightPct * 100}%` }]}
          >
            <View style={styles.grabber} />
            {title ? (
              <AppText variant="title" style={{ marginBottom: space(3) }}>
                {title}
              </AppText>
            ) : null}
            {scrollable ? (
              <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
                {children}
              </ScrollView>
            ) : (
              children
            )}
          </Animated.View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

const dialogEnter = FadeIn.duration(200).easing(EASE_OUT);
const dialogExit = FadeOut.duration(160).easing(EASE_IN);

/** Small centered dialog (Start-workout prompt, confirmations). */
export function Dialog({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), dialogExitMs);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      {visible ? (
        <Animated.View entering={backdropEnter} exiting={backdropExit} style={styles.dialogBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View entering={dialogEnter} exiting={dialogExit} style={[styles.dialog, shadow.sheet]}>
            {children}
          </Animated.View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(11,11,14,0.42)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: space(5),
    paddingTop: space(2),
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.lineStrong,
    marginBottom: space(4),
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: "rgba(11,11,14,0.42)",
    alignItems: "center",
    justifyContent: "center",
    padding: space(8),
  },
  dialog: {
    backgroundColor: colors.bg,
    borderRadius: radius.xl,
    padding: space(6),
    width: "100%",
    maxWidth: 360,
  },
});
