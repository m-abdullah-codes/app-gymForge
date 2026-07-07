import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "@/components/ui/AppText";
import { Divider, Row } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/Sheet";
import { ExerciseThumb } from "@/components/ExerciseThumb";
import { swapCandidates } from "@/engines/exercise-swap";
import { libEntry } from "@/engines/catalog";
import type { EnrichedExercise } from "@/engines/types";
import { colors, space } from "@/theme";

export function ExerciseSwapButton({
  onPress,
  disabled,
  variant = "icon",
}: {
  onPress: () => void;
  disabled?: boolean;
  variant?: "icon" | "inline" | "badge";
}) {
  if (variant === "badge") {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        hitSlop={4}
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: colors.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.line,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.35 : 1,
        }}
      >
        <Ionicons name="swap-horizontal" size={12} color={colors.ink3} />
      </Pressable>
    );
  }

  if (variant === "inline") {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        hitSlop={{ top: 6, bottom: 6, left: 0, right: 8 }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          gap: space(1),
          opacity: disabled ? 0.35 : 1,
        }}
      >
        <Ionicons name="swap-horizontal" size={13} color={colors.ink3} />
        <AppText variant="micro" tone="ink3">
          Swap
        </AppText>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={{ padding: space(1), opacity: disabled ? 0.35 : 1 }}
    >
      <Ionicons name="swap-horizontal" size={20} color={colors.ink3} />
    </Pressable>
  );
}

export function ExerciseSwapSheet({
  visible,
  onClose,
  planExercise,
  activeSlug,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  planExercise: EnrichedExercise | null;
  activeSlug: string;
  onSelect: (slug: string) => void;
}) {
  if (!planExercise) return null;
  const options = swapCandidates(planExercise);

  return (
    <Sheet visible={visible} onClose={onClose} title="Swap for…">
      {options.map((slug, i) => {
        const selected = slug === activeSlug;
        const name = slug === planExercise.slug ? planExercise.name : libEntry(slug)?.name ?? slug;
        return (
          <View key={slug}>
            {i > 0 && <Divider inset={space(15)} />}
            <Row
              onPress={() => {
                onSelect(slug);
                onClose();
              }}
            >
              <ExerciseThumb slug={slug} size={52} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="bodyMedium" numberOfLines={2}>
                  {name}
                </AppText>
              </View>
              {selected ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
            </Row>
          </View>
        );
      })}
    </Sheet>
  );
}
