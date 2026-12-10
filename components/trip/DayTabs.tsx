"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Itinerary } from "@/lib/trip/schema";

const TripMap = dynamic(() => import("./TripMap"), { ssr: false });

/** Day switcher that drives the map; the map shows geography only and never implies the plan is valid. */
export function DayTabs({ itinerary }: { itinerary: Itinerary }) {
  const t = useTranslations();
  const [day, setDay] = useState(0);
  if (itinerary.days.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <div role="tablist" className="flex flex-wrap gap-2">
        {itinerary.days.map((d, i) => (
          <Button
            key={d.date}
            role="tab"
            aria-selected={i === day}
            size="sm"
            variant={i === day ? "default" : "outline"}
            onClick={() => setDay(i)}
          >
            {t("trip.dayTab", { n: i + 1 })}
          </Button>
        ))}
      </div>
      <TripMap itinerary={itinerary} activeDay={day} />
    </div>
  );
}
