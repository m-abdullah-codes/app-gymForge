import { useEffect } from "react";
import { LogBox } from "react-native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { StatusBar } from "expo-status-bar";

// react-native-svg's press handling triggers these on the WEB shim only;
// native uses the real responder system. Suppress so dev toasts don't cover the UI.
LogBox.ignoreLogs(["Unknown event handler property", "TouchableMixin is deprecated"]);
import { colors } from "@/theme";
import { useStore } from "@/store";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const onboarded = useStore((s) => s.onboarded);
  const closeWeeks = useStore((s) => s.closeWeeks);

  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  // Close any elapsed streak weeks on launch.
  useEffect(() => {
    if (!onboarded) return;
    closeWeeks();
  }, [onboarded, closeWeeks]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: "fade_from_bottom",
          animationDuration: 220,
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
        <Stack.Screen name="record" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
        <Stack.Screen name="record/[exIdx]" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="exercise/[slug]" options={{ presentation: "modal" }} />
        <Stack.Screen name="plans" options={{ presentation: "modal" }} />
        <Stack.Screen name="settings" options={{ presentation: "modal" }} />
        <Stack.Screen name="all-exercises" options={{ presentation: "modal" }} />
        <Stack.Screen name="all-foods" options={{ presentation: "modal" }} />
      </Stack>
    </GestureHandlerRootView>
  );
}
