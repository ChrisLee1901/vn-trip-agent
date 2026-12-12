"use client";

import {
  BusIcon,
  CarIcon,
  CloudRainIcon,
  HouseIcon,
  PlaneIcon,
  TrainFrontIcon,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useLocale, useTranslations } from "next-intl";
import { type ComponentType, useEffect } from "react";
import { getPoi } from "@/lib/data";
import type { DayDiff } from "@/lib/trip/diff";
import type { Itinerary, Leg } from "@/lib/trip/schema";
import type { Violation } from "@/lib/trip/validate";
import { vnd } from "./format";
import { useSelection } from "./selection";

const modeIcon: Record<Leg["mode"], ComponentType<{ className?: string }>> = {
  bus: BusIcon,
  sleeper_bus: BusIcon,
  car: CarIcon,
  train: TrainFrontIcon,
  flight: PlaneIcon,
};
const ticketUrl = (m: Leg["mode"]) =>
  m === "train" ? "https://dsvn.vn" : m === "flight" ? null : "https://vexere.com";
const link = { target: "_blank", rel: "noopener noreferrer" } as const;

export function Timeline({
  itinerary,
  violations = [],
  estimatedPoiIds = [],
  highlight,
  headingLevel = 3,
}: {
  itinerary: Itinerary;
  violations?: Violation[];
  estimatedPoiIds?: string[];
  highlight?: DayDiff[];
  headingLevel?: 2 | 3; // 2 when the page has no h2 above (shared trip page)
}) {
  const H = `h${headingLevel}` as const;
  const t = useTranslations();
  const locale = useLocale();
  const { sel, select } = useSelection();
  // Bring the selected row into view (marker click may select one that is off-screen).
  useEffect(() => {
    if (!sel) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document
      .querySelector('[data-testid="timeline-item"][aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [sel]);
  const name = (id: string) => {
    const p = getPoi(id);
    return p ? (locale === "vi" ? p.nameVi : p.nameEn) : id;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-6">
        {itinerary.days.map((day, di) => {
          const dropped = violations.filter(
            (v) =>
              v.dayIndex === di &&
              v.poiId &&
              (v.code === "DAY_OVERFLOW" || v.code === "UNKNOWN_POI") &&
              !day.items.some((x) => x.poiId === v.poiId),
          );
          const leg = day.legIn;
          const LegIcon = leg && modeIcon[leg.mode];
          const url = leg && ticketUrl(leg.mode);
          return (
            <section key={day.date} className="flex flex-col gap-2">
              <H className="font-display text-lg">{t("trip.day", { n: di + 1, date: day.date })}</H>
              {leg && LegIcon && (
                <div className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm">
                  <LegIcon className="size-4" />
                  <span>{t("trip.legTicket", { mode: t(`mode.${leg.mode}`) })}</span>
                  <span className="text-muted-foreground">
                    {leg.departAt} · {leg.durationMin}′ · {vnd(leg.costVnd)}
                  </span>
                  {url && (
                    <a href={url} {...link} className="ml-auto text-sea underline">
                      {t("trip.realPrice")}
                    </a>
                  )}
                </div>
              )}
              {day.items.length === 0 && (
                <div className="text-muted-foreground text-sm">
                  <p>{t("trip.emptyDay")}</p>
                  {dropped.length > 0 && (
                    <p>
                      {t("trip.emptyDayDropped", {
                        names: dropped.map((v) => name(v.poiId as string)).join(", "),
                      })}
                    </p>
                  )}
                </div>
              )}
              <ol className="flex flex-col gap-2">
                {day.items.map((item, i) => {
                  const poi = getPoi(item.poiId);
                  const est = estimatedPoiIds.includes(item.poiId) ? poi?.estimated : undefined;
                  const rain = violations.some(
                    (v) => v.code === "OUTDOOR_RAIN" && v.dayIndex === di && v.poiId === item.poiId,
                  );
                  const added = highlight
                    ?.find((h) => h.date === day.date)
                    ?.added.some((a) => a.poiId === item.poiId);
                  const on = sel?.day === di && sel.poiId === item.poiId;
                  return (
                    <motion.li
                      // biome-ignore lint/suspicious/noArrayIndexKey: the same POI can repeat (DUPLICATE_POI), so the id alone is not unique
                      key={`${item.poiId}-${i}`}
                      data-testid="timeline-item"
                      data-highlight={added ? "added" : undefined}
                      aria-current={on ? "true" : undefined}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                      className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md border px-3 py-2 ${on ? "border-ink bg-accent ring-2 ring-ink" : added ? "border-sea bg-accent" : "bg-card"}`}
                    >
                      <span
                        title={est?.hours ? t("trip.estimatedNote") : undefined}
                        className="font-mono text-sm"
                      >
                        {est?.hours && "≈"}
                        {item.start}
                      </span>
                      <button
                        type="button"
                        aria-label={t("trip.showOnMap", { name: name(item.poiId) })}
                        onClick={() => select({ day: di, poiId: item.poiId })}
                        className="cursor-pointer rounded-sm text-left font-medium underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ink"
                      >
                        {name(item.poiId)}
                      </button>
                      <span className="text-muted-foreground text-sm">{item.durationMin}′</span>
                      {est?.hours && (
                        <span className="text-muted-foreground text-xs">
                          {t("trip.estimatedHours")}
                        </span>
                      )}
                      {poi?.indoor && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                          <HouseIcon className="size-3" />
                          {t("trip.indoor")}
                        </span>
                      )}
                      {rain && (
                        <span
                          data-testid="rain-warning"
                          title={t("trip.rainWarn")}
                          role="img"
                          aria-label={t("trip.rainWarn")}
                          className="text-danger"
                        >
                          <CloudRainIcon className="size-4" />
                        </span>
                      )}
                      <span className="ml-auto text-sm">
                        {poi ? (
                          <a
                            href={poi.provenance.url}
                            {...link}
                            title={t("trip.priceNote", {
                              date: poi.provenance.checkedAt.split("-").reverse().join("/"),
                            })}
                            className="underline decoration-dotted"
                          >
                            {est?.price && "≈"}
                            {vnd(item.costVnd)}
                          </a>
                        ) : (
                          vnd(item.costVnd)
                        )}
                      </span>
                      {est?.price && (
                        <span
                          className="text-muted-foreground text-xs"
                          title={t("trip.estimatedNote")}
                        >
                          {t("trip.estimatedPrice")}
                        </span>
                      )}
                    </motion.li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </MotionConfig>
  );
}
