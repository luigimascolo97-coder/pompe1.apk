// Selettore rapido dell'anno, uguale in Home, menu laterale e Piano spese (elenco dinamico dall'orologio del telefono e dall'archivio).
import { useEffect, useRef, type ComponentRef } from "react";
import { ScrollView } from "react-native";

import { Chip } from "@/src/components/ui";
import { setYear, useYear, useYears } from "@/src/lib/year";
import { spacing } from "@/src/theme";

export function YearChips({ testID = "year" }: { testID?: string }) {
  const year = useYear();
  const years = useYears();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const idx = years.indexOf(year);
  // con molti anni porta in vista quello attivo
  useEffect(() => {
    ref.current?.scrollTo({ x: Math.max(0, idx - 1) * 84, animated: false });
  }, [idx, years.length]);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} style={{ flexGrow: 0, flexShrink: 0 }} testID={`${testID}-chips`}>
      {years.map((y) => (
        <Chip key={y} label={String(y)} selected={y === year} onPress={() => setYear(y)} testID={`${testID}-${y}`} />
      ))}
    </ScrollView>
  );
}
