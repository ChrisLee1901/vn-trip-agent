"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { vnd } from "./format";

export function CostCard({ total, budget, usd }: { total: number; budget: number; usd?: number }) {
  const t = useTranslations("trip");
  const pct = budget > 0 ? Math.min(100, Math.round((total / budget) * 100)) : 100;
  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{t("total")}</span>
        <span className="font-display text-xl">{vnd(total)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={t("total")}
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={Math.min(total, budget)}
        className="h-2 overflow-hidden rounded-sm bg-surface"
      >
        <div
          className={cn("h-full", total > budget ? "bg-danger" : "bg-success")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-muted-foreground text-sm">{t("budget", { amount: vnd(budget) })}</p>
      {usd !== undefined && <p className="text-sm">{t("usd", { amount: Math.round(usd) })}</p>}
      <p className="text-muted-foreground text-sm">{t("costNote")}</p>
    </div>
  );
}
