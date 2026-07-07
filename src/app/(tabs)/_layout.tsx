import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Tabs, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { AppText } from "@/components/ui/AppText";
import { Button, Card } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/Sheet";
import { colors, radius, shadow, space } from "@/theme";
import { useStore } from "@/store";

const TABS = [
  { name: "workouts", label: "Workouts", icon: "barbell-outline", iconActive: "barbell" },
  { name: "body", label: "Body", icon: "body-outline", iconActive: "body" },
  { name: "meals", label: "Meals", icon: "restaurant-outline", iconActive: "restaurant" },
  { name: "leaderboard", label: "Ranks", icon: "trophy-outline", iconActive: "trophy" },
] as const;

const LINES = [
  "Show up for yourself — that's the whole game.",
  "One good session beats a perfect plan.",
  "The streak doesn't build itself. You do.",
  "Future you is watching. Make it a good one.",
];

function StartIcon() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Path d="M8 5.5v13l11-6.5-11-6.5Z" fill={colors.onAccent} />
    </Svg>
  );
}

function TabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const [dialog, setDialog] = useState(false);
  const activeSession = useStore((s) => s.activeSession);
  const line = LINES[new Date().getDate() % LINES.length];

  const items = [TABS[0], TABS[1], null, TABS[2], TABS[3]];

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space(2)) }]}>
      {items.map((tab, i) => {
        if (!tab) {
          return (
            <Pressable
              key="start"
              onPress={() => (activeSession ? router.push("/record") : setDialog(true))}
              style={({ pressed }) => [styles.start, pressed && { transform: [{ scale: 0.94 }] }]}
            >
              <StartIcon />
            </Pressable>
          );
        }
        const idx = state.routes.findIndex((r: any) => r.name === tab.name);
        const active = state.index === idx;
        return (
          <Pressable key={tab.name} onPress={() => navigation.navigate(tab.name)} style={styles.tab}>
            <Ionicons
              name={(active ? tab.iconActive : tab.icon) as any}
              size={23}
              color={active ? colors.ink : colors.ink3}
            />
            <AppText variant="micro" tone={active ? "ink" : "ink3"}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}

      <Dialog visible={dialog} onClose={() => setDialog(false)}>
        <AppText variant="micro" tone="accent" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
          Today's workout
        </AppText>
        <AppText variant="title" style={{ marginBottom: space(2) }}>
          Ready when you are.
        </AppText>
        <AppText variant="body" tone="ink2" style={{ marginBottom: space(5) }}>
          {line}
        </AppText>
        <Button
          label="Record"
          kind="accent"
          onPress={() => {
            setDialog(false);
            router.push("/record");
          }}
        />
        <Button label="Not now" kind="ghost" size="md" style={{ marginTop: space(2) }} onPress={() => setDialog(false)} />
      </Dialog>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="workouts" />
      <Tabs.Screen name="body" />
      <Tabs.Screen name="meals" />
      <Tabs.Screen name="leaderboard" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: space(2),
    paddingHorizontal: space(2),
  },
  tab: {
    flex: 1,
    alignItems: "center",
    gap: 3,
    paddingVertical: space(1),
  },
  start: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -space(6),
    marginHorizontal: space(2),
    ...shadow.card,
    shadowColor: colors.accent,
    shadowOpacity: 0.35,
  },
});
