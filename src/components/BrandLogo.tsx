import { View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { BRAND_LOGO } from "@/media/brand";
import { colors, radius } from "@/theme";

/** Contour wordmark — white tile by default so the black mark reads on any surface. */
export function BrandLogo({
  size = 42,
  round = radius.md,
  pad = 6,
  backgroundColor = colors.bg,
  style,
}: {
  size?: number;
  round?: number;
  pad?: number;
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const imageSize = Math.max(0, size - pad * 2);

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: round,
          backgroundColor,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        },
        style,
      ]}
    >
      <Image source={BRAND_LOGO} style={{ width: imageSize, height: imageSize }} contentFit="contain" />
    </View>
  );
}
