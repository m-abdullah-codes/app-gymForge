/**
 * Thin wrapper so list screens share one virtualized list import.
 * FlatList with sane defaults is plenty for our list sizes (≤180 rows);
 * kept behind one name so a swap to FlashList later is a one-line change.
 */
import { FlatList, type FlatListProps } from "react-native";

export function FlashListCompat<T>(props: FlatListProps<T>) {
  return (
    <FlatList
      initialNumToRender={14}
      maxToRenderPerBatch={16}
      windowSize={9}
      removeClippedSubviews
      showsVerticalScrollIndicator={false}
      {...props}
    />
  );
}
