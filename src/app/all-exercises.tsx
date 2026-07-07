import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { FlashListCompat as List } from "@/components/ui/FlatListCompat";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/ui/AppText";
import { Chip, Divider } from "@/components/ui/primitives";
import { ExerciseRow } from "@/components/workout/ExerciseRow";
import { colors, radius, space } from "@/theme";
import { EXERCISE_LIBRARY } from "@/engines/catalog";
import { GROUP_LABELS, MUSCLE_GROUP, type Muscle, type MuscleGroup } from "@/engines/muscles";
import { goBack } from "@/engines/nav";

const GROUPS: (MuscleGroup | "all")[] = ["all", "push", "pull", "legs", "core"];

export default function AllExercises() {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<MuscleGroup | "all">("all");

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(EXERCISE_LIBRARY)
      .filter(([slug, e]) => {
        if (slug === "cardio") return false;
        if (q && !e.name.toLowerCase().includes(q)) return false;
        if (group !== "all") {
          const g = e.primaryMuscles?.[0] ? MUSCLE_GROUP[e.primaryMuscles[0] as Muscle] : null;
          if (g !== group) return false;
        }
        return true;
      })
      .map(([slug, e]) => ({ slug, entry: e }))
      .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
  }, [query, group]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: space(5) }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space(4) }}>
          <AppText variant="title">All exercises</AppText>
          <Pressable onPress={goBack} style={{ padding: space(2) }}>
            <Ionicons name="close" size={24} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.ink3} />
          <TextInput
            style={{ flex: 1, fontSize: 15, color: colors.ink, paddingVertical: space(2.5) }}
            placeholder="Search movements"
            placeholderTextColor={colors.ink3}
            value={query}
            onChangeText={setQuery}
          />
        </View>

        <View style={{ flexDirection: "row", gap: space(2), marginBottom: space(2) }}>
          {GROUPS.map((g) => (
            <Chip
              key={g}
              label={g === "all" ? "All" : GROUP_LABELS[g]}
              active={group === g}
              onPress={() => setGroup(g)}
            />
          ))}
        </View>
      </View>

      <List
        data={items}
        keyExtractor={(it: any) => it.slug}
        contentContainerStyle={{ paddingHorizontal: space(5), paddingBottom: space(12) }}
        renderItem={({ item, index }: any) => (
          <View>
            {index > 0 && <Divider inset={space(17)} />}
            <ExerciseRow
              slug={item.slug}
              name={item.entry.name}
              detail={item.entry.primaryMuscles?.join(", ")}
              showHelp={false}
            />
          </View>
        )}
      />
    </View>
  );
}

const styles = {
  search: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space(2),
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space(3),
    marginVertical: space(3),
  },
};
