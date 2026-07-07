import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { FlashListCompat as List } from "@/components/ui/FlatListCompat";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/ui/AppText";
import { Button, Chip, Divider } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/Sheet";
import { colors, radius, space } from "@/theme";
import { ALL_FOODS, FOOD_CATEGORIES, mealEngine, type FoodItem } from "@/engines/meal";
import { goBack } from "@/engines/nav";
import { useStore } from "@/store";
import { todayISO } from "@/engines/dates";

type Row = { type: "header"; title: string } | { type: "item"; item: FoodItem };

export default function AllFoods() {
  const insets = useSafeAreaInsets();
  const { log } = useLocalSearchParams<{ log?: string }>();
  const logMode = log === "1"; // opened from Meals → "Ate something else too"
  const logCustomFood = useStore((s) => s.logCustomFood);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [pick, setPick] = useState<FoodItem | null>(null);
  const [portions, setPortions] = useState(1);
  const [justLogged, setJustLogged] = useState<string | null>(null);

  const rows = useMemo<Row[]>(() => {
    let items: FoodItem[];
    if (query.trim()) {
      items = mealEngine.searchFoods(query, 40);
    } else {
      items = ALL_FOODS;
    }
    if (cat) items = items.filter((i) => i.category === cat);
    const out: Row[] = [];
    for (const c of FOOD_CATEGORIES) {
      const group = items.filter((i) => i.category === c);
      if (!group.length) continue;
      out.push({ type: "header", title: c });
      for (const item of group) out.push({ type: "item", item });
    }
    return out;
  }, [query, cat]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: space(5) }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space(4) }}>
          <AppText variant="title">All foods</AppText>
          <Pressable onPress={goBack} style={{ padding: space(2) }}>
            <Ionicons name="close" size={24} color={colors.ink} />
          </Pressable>
        </View>
        <AppText variant="caption" tone="ink3" style={{ marginTop: 2 }}>
          {ALL_FOODS.length} foods · per-serving values, homemade preparation
        </AppText>
        {logMode && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space(2),
              backgroundColor: colors.accentSoft,
              borderRadius: radius.md,
              paddingHorizontal: space(3),
              paddingVertical: space(2),
              marginTop: space(2),
            }}
          >
            <Ionicons name="add-circle" size={16} color={colors.accent} />
            <AppText variant="captionMedium" tone="accent">
              {justLogged ? `${justLogged} logged ✓ — add more or close` : "Tap any food to log it to today's intake"}
            </AppText>
          </View>
        )}

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: space(2),
            backgroundColor: colors.surface,
            borderRadius: radius.md,
            paddingHorizontal: space(3),
            marginVertical: space(3),
          }}
        >
          <Ionicons name="search" size={18} color={colors.ink3} />
          <TextInput
            style={{ flex: 1, fontSize: 15, color: colors.ink, paddingVertical: space(2.5) }}
            placeholder="Search — daal, anda, biryani…"
            placeholderTextColor={colors.ink3}
            value={query}
            onChangeText={setQuery}
          />
        </View>
      </View>

      <View style={{ marginBottom: space(2) }}>
        <List
          horizontal
          data={["All", ...FOOD_CATEGORIES]}
          keyExtractor={(c: any) => c}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space(5), gap: space(2) }}
          renderItem={({ item: c }: any) => (
            <Chip
              label={c}
              active={c === "All" ? cat === null : cat === c}
              onPress={() => setCat(c === "All" ? null : c)}
            />
          )}
        />
      </View>

      <List
        data={rows}
        keyExtractor={(r: any, i: number) => (r.type === "header" ? `h-${r.title}` : `i-${r.item.id}`)}
        contentContainerStyle={{ paddingHorizontal: space(5), paddingBottom: space(12) }}
        renderItem={({ item: row }: any) =>
          row.type === "header" ? (
            <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginTop: space(5), marginBottom: space(1) }}>
              {row.title}
            </AppText>
          ) : (
            <Pressable
              disabled={!logMode}
              onPress={() => {
                setPortions(1);
                setPick(row.item);
              }}
              style={({ pressed }) => [
                { paddingVertical: space(2.5), borderBottomWidth: 0.5, borderBottomColor: colors.line },
                pressed && logMode && { backgroundColor: colors.surface },
              ]}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <AppText variant="bodyMedium" style={{ flex: 1 }} numberOfLines={1}>
                  {row.item.name}
                </AppText>
                <AppText variant="captionMedium" tone="ink2">
                  {row.item.kcal} kcal
                </AppText>
                {logMode && <Ionicons name="add-circle-outline" size={20} color={colors.ink3} style={{ marginLeft: space(2) }} />}
              </View>
              <AppText variant="caption" tone="ink3" style={{ marginTop: 1 }}>
                {row.item.serving} · P {row.item.protein_g}g · C {row.item.carbs_g}g · F {row.item.fat_g}g
              </AppText>
            </Pressable>
          )
        }
      />

      {/* Portion picker → logs to today's intake */}
      <Sheet visible={pick !== null} onClose={() => setPick(null)} title={pick?.name} scrollable={false}>
        {pick && (
          <View style={{ paddingBottom: space(4) }}>
            <AppText variant="caption" tone="ink3" style={{ marginBottom: space(4) }}>
              {pick.serving} per portion · {pick.kcal} kcal · P {pick.protein_g}g
            </AppText>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space(6), marginBottom: space(4) }}>
              <Pressable
                onPress={() => setPortions(Math.max(0.5, portions - 0.5))}
                style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" }}
              >
                <AppText variant="title">−</AppText>
              </Pressable>
              <View style={{ alignItems: "center", minWidth: 110 }}>
                <AppText variant="display">{portions}</AppText>
                <AppText variant="caption" tone="ink3">
                  portion{portions !== 1 ? "s" : ""} · {Math.round(pick.kcal * portions)} kcal
                </AppText>
              </View>
              <Pressable
                onPress={() => setPortions(Math.min(6, portions + 0.5))}
                style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" }}
              >
                <AppText variant="title">+</AppText>
              </Pressable>
            </View>
            <Button
              label="Log to today"
              kind="accent"
              onPress={() => {
                logCustomFood(todayISO(), { itemId: pick.id, portions, source: "manual" });
                setJustLogged(pick.name);
                setPick(null);
              }}
            />
          </View>
        )}
      </Sheet>
    </View>
  );
}
