"use client";

import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

export type Selection = { day: number; poiId: string } | null;
type Ctx = { sel: Selection; select: (s: Selection) => void };

// Without a provider (tests, lone Timeline) selection is inert.
const Sel = createContext<Ctx>({ sel: null, select: () => {} });
export const useSelection = () => useContext(Sel);

/** Shared by DayTabs/map and Timeline. Picking the selected item again clears it.
 * shortcut: keyed by (day, poiId), so a POI repeated within one day selects its first row, fix if duplicates become legal. */
export function TripSelection({ children }: { children: ReactNode }) {
  const [sel, set] = useState<Selection>(null);
  const value = useMemo<Ctx>(
    () => ({
      sel,
      select: (s) => set(s && sel && s.day === sel.day && s.poiId === sel.poiId ? null : s),
    }),
    [sel],
  );
  return <Sel.Provider value={value}>{children}</Sel.Provider>;
}
