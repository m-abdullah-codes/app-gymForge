import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { AppText } from "@/components/ui/AppText";
import { MembershipCard } from "@/components/MembershipCard";
import { Button, Card, Divider, Row, Screen } from "@/components/ui/primitives";
import { space } from "@/theme";
import { useStore } from "@/store";
import { addDays, formatShort, todayISO } from "@/engines/dates";

export default function MembershipHub() {
  const onboarded = useStore((s) => s.onboarded);
  const answers = useStore((s) => s.answers);
  const streak = useStore((s) => s.streak);
  const memberSinceISO = streak?.planStartISO ?? todayISO();
  const validThroughISO = addDays(memberSinceISO, 30);

  return (
    <Screen>
      <View style={styles.header}>
        <AppText variant="display">Your Membership</AppText>
      </View>

      <View style={styles.cardBleed}>
        <MembershipCard name={answers?.name} validThroughISO={validThroughISO} />
      </View>

      <View style={styles.cta}>
        {onboarded ? (
          <Button label="Continue training" kind="primary" onPress={() => router.replace("/(tabs)/workouts")} />
        ) : (
          <Button label="Start Onboarding" kind="accent" onPress={() => router.push("/onboarding")} />
        )}
      </View>

      {!onboarded && (
        <AppText variant="caption" tone="ink3" style={styles.onboardingHint}>
          A few quick questions pick your training plan and meal plan.
        </AppText>
      )}

      {onboarded && (
        <View style={styles.details}>
          <AppText variant="micro" tone="ink3" style={styles.eyebrow}>
            Membership
          </AppText>
          <Card flat>
            <Row>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMedium">Member since</AppText>
              </View>
              <AppText variant="body" tone="ink2">
                {formatShort(streak?.planStartISO ?? todayISO())}
              </AppText>
            </Row>
            <Divider />
            <Row>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMedium">Home gym</AppText>
              </View>
              <AppText variant="body" tone="ink2">
                Contour Downtown
              </AppText>
            </Row>
            <Divider />
            <Row onPress={() => router.push("/settings")}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMedium">Settings & plan</AppText>
              </View>
              <AppText variant="body" tone="ink3">
                ›
              </AppText>
            </Row>
          </Card>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: space(8),
    marginBottom: space(7),
  },
  eyebrow: {
    textTransform: "uppercase",
    marginBottom: space(2),
  },
  cardBleed: {
    marginHorizontal: -space(4),
  },
  cta: {
    marginTop: space(7),
  },
  onboardingHint: {
    textAlign: "center",
    marginTop: space(4),
  },
  details: {
    marginTop: space(8),
  },
});
