"use client";

import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { getPoi } from "@/lib/data";
import { minTripCostVnd } from "@/lib/trip/schedule";
import type { Itinerary, PlanStatus } from "@/lib/trip/schema";
import { weekdayOf } from "@/lib/trip/time";
import type { Violation } from "@/lib/trip/validate";
import { vnd } from "./format";

export function PlanStatusBanner({
  status,
  violations,
  itinerary,
  onAsk,
}: {
  status: PlanStatus;
  violations: Violation[];
  itinerary: Itinerary | null;
  onAsk: (text: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const card = "rounded-md border p-4 flex flex-col gap-2";

  if (!itinerary)
    return (
      <div role="alert" className={`${card} border-danger`}>
        <p>{t("trip.noItinerary")}</p>
        <Button className="self-start" onClick={() => onAsk(t("trip.retryMessage"))}>
          {t("trip.retry")}
        </Button>
      </div>
    );

  if (status === "valid")
    return (
      <span className="animate-stamp-in inline-flex w-fit rotate-[-2deg] items-center rounded-stamp border-2 border-success px-3 py-1 font-semibold text-success text-sm uppercase">
        {t("trip.checked")}
      </span>
    );

  if (status === "infeasible")
    return (
      <div role="alert" className={`${card} border-danger`}>
        <p className="font-medium text-danger">{t("trip.infeasibleTitle")}</p>
        <p>
          {t("trip.infeasibleMin", {
            min: vnd(minTripCostVnd(itinerary.days, itinerary.travelers)),
            budget: vnd(itinerary.budgetVnd),
          })}
        </p>
        <p className="text-muted-foreground text-sm">{t("trip.infeasibleHints")}</p>
      </div>
    );

  // OUTDOOR_RAIN is only a hint on the timeline item, not a reason the plan is invalid.
  const shown = violations.filter((v) => v.code !== "OUTDOOR_RAIN");
  const text = (v: Violation) => {
    const poi = v.poiId ? getPoi(v.poiId) : undefined;
    const wd = weekdayOf(itinerary.days[v.dayIndex]?.date ?? itinerary.startDate);
    const weekday = t(`weekday.${wd}`);
    const key = v.code === "CLOSED" && poi?.closedWeekdays.includes(wd) ? "CLOSED_weekday" : v.code;
    const name = poi ? (locale === "vi" ? poi.nameVi : poi.nameEn) : (v.poiId ?? "");
    return t(`violations.${key}`, { day: v.dayIndex + 1, poi: name, weekday });
  };
  return (
    <div role="alert" className={`${card} border-danger`}>
      <p className="font-medium text-danger">{t("trip.invalid")}</p>
      <ul className="list-disc pl-5 text-sm">
        {shown.map((v, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list, same code may repeat
          <li key={i}>{text(v)}</li>
        ))}
      </ul>
      <Button className="self-start" onClick={() => onAsk(t("trip.fixMessage"))}>
        {t("trip.fix")}
      </Button>
    </div>
  );
}
