/** Small shared primitives: Screen, Card, Button, Chip, Row, Skeleton, ImagePlaceholder, Bar. */
import { type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image, type ImageSource } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useEffect } from "react";
import { colors, radius, shadow, space } from "@/theme";
import { AppText } from "./AppText";

export function Screen({
  children,
  scroll = true,
  padded = true,
  style,
  bottomInset = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  bottomInset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const pad = padded ? { paddingHorizontal: space(5) } : null;
  if (!scroll) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }, pad, style]}>{children}</View>
    );
  }
  return (
    <ScrollView
      style={[styles.screen, { paddingTop: insets.top }]}
      contentContainerStyle={[pad, { paddingBottom: bottomInset ? space(30) : space(6) }, style]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

export function Card({
  children,
  style,
  onPress,
  flat = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  flat?: boolean;
}) {
  const base = [styles.card, flat ? styles.cardFlat : shadow.card, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

export function Button({
  label,
  onPress,
  kind = "primary",
  size = "lg",
  disabled,
  style,
  left,
}: {
  label: string;
  onPress?: () => void;
  kind?: "primary" | "accent" | "ghost" | "outline";
  size?: "lg" | "md" | "sm";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  left?: ReactNode;
}) {
  const h = size === "lg" ? 54 : size === "md" ? 44 : 36;
  const bg =
    kind === "primary" ? colors.ink : kind === "accent" ? colors.accent : "transparent";
  const border = kind === "outline" ? { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.lineStrong } : null;
  const tone = kind === "primary" || kind === "accent" ? "onAccent" : "ink";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        {
          height: h,
          borderRadius: radius.full,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: space(2),
          paddingHorizontal: size === "sm" ? space(4) : space(6),
          opacity: disabled ? 0.35 : pressed ? 0.85 : 1,
        },
        border,
        style,
      ]}
    >
      {left}
      <AppText variant={size === "sm" ? "captionMedium" : "heading"} tone={tone as any}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Chip({
  label,
  active = false,
  accent = false,
  onPress,
  style,
}: {
  label: string;
  active?: boolean;
  accent?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const inner = (
    <View
      style={[
        styles.chip,
        active && { backgroundColor: colors.ink, borderColor: colors.ink },
        accent && { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
        style,
      ]}
    >
      <AppText variant="captionMedium" tone={active ? "onAccent" : accent ? "accent" : "ink2"}>
        {label}
      </AppText>
    </View>
  );
  if (onPress) return <Pressable onPress={onPress}>{inner}</Pressable>;
  return inner;
}

export function Row({
  children,
  onPress,
  style,
  ...rest
}: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  if (!onPress) return <View style={[styles.row, style]}>{children as any}</View>;
  return (
    <Pressable
      onPress={onPress}
      {...rest}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }, style]}
    >
      {children}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: inset }} />;
}

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const v = useSharedValue(0.45);
  useEffect(() => {
    v.value = withRepeat(withTiming(1, { duration: 800 }), -1, true);
  }, [v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value }));
  return <Animated.View style={[{ backgroundColor: colors.surfaceAlt, borderRadius: radius.sm }, a, style]} />;
}

/**
 * Tasteful neutral fill where a real photo will eventually live.
 * Layered soft shapes so it reads as an intentional design, never a broken box.
 */
export function ImagePlaceholder({
  style,
  dark = false,
  source,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
  source?: ImageSource;
  children?: ReactNode;
}) {
  const base = dark ? "#232329" : colors.surfaceAlt;
  const blob = dark ? "#2E2E36" : "#E3E3E8";
  const blob2 = dark ? "#38383F" : "#DBDBE1";
  return (
    <View style={[{ backgroundColor: base, overflow: "hidden" }, style]}>
      {source ? (
        <>
          <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" />
          {dark && <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.48)" }]} />}
        </>
      ) : (
        <>
          <View style={{ position: "absolute", width: 260, height: 260, borderRadius: 130, backgroundColor: blob, top: -90, right: -70 }} />
          <View style={{ position: "absolute", width: 180, height: 180, borderRadius: 90, backgroundColor: blob2, bottom: -60, left: -40 }} />
          <View style={{ position: "absolute", width: 90, height: 90, borderRadius: 45, backgroundColor: blob, bottom: 30, right: 60, opacity: 0.7 }} />
        </>
      )}
      {children}
    </View>
  );
}

export function Bar({
  progress,
  height = 6,
  color = colors.ink,
  track = colors.surfaceAlt,
  style,
}: {
  progress: number; // 0–1
  height?: number;
  color?: string;
  track?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: track, overflow: "hidden" }, style]}>
      <View
        style={{
          width: `${Math.min(100, Math.max(0, progress * 100))}%`,
          height: "100%",
          borderRadius: height / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    padding: space(4),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  cardFlat: { backgroundColor: colors.surface, borderColor: "transparent" },
  chip: {
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    alignSelf: "flex-start",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
    paddingVertical: space(3),
    paddingHorizontal: space(1),
  },
});
