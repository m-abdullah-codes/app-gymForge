import { Pressable, StyleSheet, View } from "react-native";
import { colors, radius, space } from "@/theme";
import { AppText } from "./AppText";

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.wrap}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.item, active && styles.active]}
          >
            <AppText variant="captionMedium" tone={active ? "ink" : "ink3"}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 3,
  },
  item: {
    flex: 1,
    paddingVertical: space(2),
    alignItems: "center",
    borderRadius: radius.md - 3,
  },
  active: {
    backgroundColor: colors.bg,
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
});
