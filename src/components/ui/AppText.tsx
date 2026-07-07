import { Text, type TextProps, type TextStyle } from "react-native";
import { colors, type } from "@/theme";

type Variant = keyof typeof type;
type Tone = "ink" | "ink2" | "ink3" | "accent" | "onAccent";

const toneColor: Record<Tone, string> = {
  ink: colors.ink,
  ink2: colors.ink2,
  ink3: colors.ink3,
  accent: colors.accent,
  onAccent: colors.onAccent,
};

export function AppText({
  variant = "body",
  tone = "ink",
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: Tone }) {
  return <Text {...rest} style={[type[variant] as TextStyle, { color: toneColor[tone] }, style]} />;
}
