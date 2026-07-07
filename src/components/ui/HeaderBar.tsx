import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "./AppText";
import { colors, space } from "@/theme";

/** Page header shared by every tab: title + settings + membership/account. */
export function HeaderBar({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: space(3),
        marginBottom: space(4),
      }}
    >
      <AppText variant="display">{title}</AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space(1) }}>
        {right}
        <Pressable onPress={() => router.push("/settings")} style={{ padding: space(2) }} hitSlop={4}>
          <Ionicons name="options-outline" size={24} color={colors.ink} />
        </Pressable>
        <Pressable onPress={() => router.push("/")} style={{ padding: space(2) }} hitSlop={4}>
          <Ionicons name="person-circle-outline" size={26} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  );
}
