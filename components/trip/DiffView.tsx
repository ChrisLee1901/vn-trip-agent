"use client";

import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { getPoi } from "@/lib/data";
import { diffItinerary } from "@/lib/trip/diff";
import type { Itinerary } from "@/lib/trip/schema";

export function DiffView({
  before,
  after,
  onKeep,
  onRevert,
}: {
  before: Itinerary;
  after: Itinerary;
  onKeep: () => void;
  onRevert: () => void;
}) {
  const t = useTranslations("diff");
  const locale = useLocale();
  const name = (id: string) => {
    const p = getPoi(id);
    return p ? (locale === "vi" ? p.nameVi : p.nameEn) : id;
  };
  const diffs = diffItinerary(before, after).filter(
    (d) => d.added.length + d.removed.length + d.moved.length > 0,
  );
  return (
    <div data-testid="diff-view" className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <h3 className="font-display text-base">{t("title")}</h3>
      {diffs.length === 0 && <p className="text-muted-foreground">{t("same")}</p>}
      {diffs.map((d) => (
        <div key={d.date}>
          <p className="font-medium">{d.date}</p>
          <ul className="flex flex-col gap-1">
            {d.removed.map((i) => (
              <li key={`r-${i.poiId}`} data-testid="diff-removed" className="line-through">
                <span className="sr-only">{t("removed")}: </span>
                {name(i.poiId)}
              </li>
            ))}
            {d.added.map((i) => (
              <li key={`a-${i.poiId}`} data-testid="diff-added" className="rounded bg-accent px-1">
                <span className="sr-only">{t("added")}: </span>+ {name(i.poiId)}
              </li>
            ))}
            {d.moved.map((m) => (
              <li key={`m-${m.poiId}`} data-testid="diff-moved">
                {name(m.poiId)} · {t("moved", { from: m.from, to: m.to })}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex gap-2">
        <Button onClick={onKeep}>{t("keep")}</Button>
        <Button variant="outline" onClick={onRevert}>
          {t("revert")}
        </Button>
      </div>
    </div>
  );
}
