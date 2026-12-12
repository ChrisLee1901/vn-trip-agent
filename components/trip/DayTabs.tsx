"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Itinerary } from "@/lib/trip/schema";
import { useSelection } from "./selection";

const TripMap = dynamic(() => import("./TripMap"), {
  ssr: false,
  loading: () => <div className="h-72" />, // reserve the map box: no layout shift when the chunk lands
});

/** Day switcher that drives the map; the map shows geography only and never implies the plan is valid. */
export function DayTabs({ itinerary }: { itinerary: Itinerary }) {
  const t = useTranslations();
  const [sel, setDay] = useState(0);
  const { sel: picked } = useSelection();
  // A pick made in the Timeline moves the tabs to that day.
  useEffect(() => {
    if (picked) setDay(picked.day);
  }, [picked]);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  // Mount the heavy map chunk after the text plan is interactive (keeps TBT low on mobile).
  const [mapOn, setMapOn] = useState(false);
  useEffect(() => {
    // shortcut: fixed 1.5s delay to keep TBT low, replace with requestIdleCallback/IntersectionObserver if the map feels late
    const id = setTimeout(() => setMapOn(true), 1500);
    return () => clearTimeout(id);
  }, []);
  const n = itinerary.days.length;
  if (n === 0) return null;
  const day = Math.min(sel, n - 1); // itinerary can shrink between renders

  const go = (i: number) => {
    setDay(i);
    tabs.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const next = {
      ArrowRight: (day + 1) % n,
      ArrowLeft: (day + n - 1) % n,
      Home: 0,
      End: n - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    go(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div role="tablist" className="flex flex-wrap gap-2" onKeyDown={onKey}>
        {itinerary.days.map((d, i) => (
          <Button
            key={d.date}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            id={`daytab-${i}`}
            role="tab"
            aria-selected={i === day}
            aria-controls="daytab-panel"
            tabIndex={i === day ? 0 : -1}
            size="sm"
            variant={i === day ? "default" : "outline"}
            onClick={() => setDay(i)}
          >
            {t("trip.dayTab", { n: i + 1 })}
          </Button>
        ))}
      </div>
      <div role="tabpanel" id="daytab-panel" aria-labelledby={`daytab-${day}`}>
        {mapOn ? <TripMap itinerary={itinerary} activeDay={day} /> : <div className="h-72" />}
      </div>
    </div>
  );
}
