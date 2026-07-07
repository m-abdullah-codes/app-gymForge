import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Screen } from "@/components/ui/primitives";
import { HeaderBar } from "@/components/ui/HeaderBar";
import { Segmented } from "@/components/ui/Segmented";
import { colors, space } from "@/theme";
import { useStore } from "@/store";
import { TargetsTab } from "@/components/body/TargetsTab";
import { SilhouetteTab } from "@/components/body/SilhouetteTab";
import { ProgressTab } from "@/components/body/ProgressTab";

type Tab = "targets" | "body" | "progress";

export default function Body() {
  const onboarded = useStore((s) => s.onboarded);
  const streak = useStore((s) => s.streak);
  const closeWeeks = useStore((s) => s.closeWeeks);
  const setStreakPaused = useStore((s) => s.setStreakPaused);
  const [tab, setTab] = useState<Tab>("body"); // default: middle tab

  useEffect(() => {
    closeWeeks();
  }, [closeWeeks]);

  if (!onboarded) {
    return (
      <Screen>
        <HeaderBar title="Body" />
        <Card flat style={{ alignItems: "center", padding: space(8) }}>
          <AppText variant="body" tone="ink2" style={{ textAlign: "center", marginBottom: space(4) }}>
            Your body map fills in as you train. Start with onboarding.
          </AppText>
          <Button label="Start Onboarding" kind="accent" size="md" onPress={() => router.push("/onboarding")} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <HeaderBar
        title="Body"
        right={
          streak ? (
            <Pressable
              onPress={() => setStreakPaused(!streak.paused)}
              style={{ padding: space(2) }}
              hitSlop={4}
            >
              <Ionicons name={streak.paused ? "play-circle-outline" : "pause-circle-outline"} size={25} color={streak.paused ? colors.accent : colors.ink} />
            </Pressable>
          ) : null
        }
      />

      <Segmented
        options={[
          { value: "targets", label: "Targets" },
          { value: "body", label: "My Body" },
          { value: "progress", label: "Progress" },
        ]}
        value={tab}
        onChange={setTab}
      />

      <Animated.View key={tab} entering={FadeIn.duration(160)} style={{ marginTop: space(5) }}>
        {tab === "targets" && <TargetsTab />}
        {tab === "body" && <SilhouetteTab />}
        {tab === "progress" && <ProgressTab />}
      </Animated.View>
    </Screen>
  );
}
