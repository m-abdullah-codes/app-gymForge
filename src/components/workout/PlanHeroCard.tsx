import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "@/components/ui/AppText";
import { Bar, ImagePlaceholder } from "@/components/ui/primitives";
import { colors, radius, space } from "@/theme";
import { uiImageSource } from "@/media/ui-images";

export function PlanHeroCard({
  planName,
  todayLabel,
  weekNo,
  totalWeeks,
  onPress,
}: {
  planName: string;
  todayLabel: string;
  weekNo: number;
  totalWeeks: number;
  onPress: () => void;
}) {
  const progress = totalWeeks > 0 ? weekNo / totalWeeks : 0;

  return (
    <ImagePlaceholder
      dark
      source={uiImageSource("workout-page-card")}
      style={{ borderRadius: radius.xl, minHeight: 148 }}
    >
      <Pressable
        onPress={onPress}
        style={({ pressed }) => ({
          flex: 1,
          padding: space(5),
          opacity: pressed ? 0.92 : 1,
        })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <AppText variant="micro" style={{ color: "rgba(255,255,255,0.58)", letterSpacing: 0.6 }}>
            WEEK {weekNo} OF {totalWeeks}
          </AppText>
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "rgba(255,255,255,0.12)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="chevron-forward" size={14} color="rgba(255,255,255,0.9)" />
          </View>
        </View>

        <View style={{ flex: 1, justifyContent: "flex-end", marginTop: space(5), gap: space(1.5) }}>
          <AppText variant="title" tone="onAccent" numberOfLines={2}>
            {planName}
          </AppText>
          <AppText variant="caption" style={{ color: "rgba(255,255,255,0.72)" }} numberOfLines={1}>
            Today · {todayLabel}
          </AppText>
          <Bar
            progress={progress}
            height={3}
            color="rgba(255,255,255,0.92)"
            track="rgba(255,255,255,0.18)"
            style={{ marginTop: space(2) }}
          />
        </View>
      </Pressable>
    </ImagePlaceholder>
  );
}
