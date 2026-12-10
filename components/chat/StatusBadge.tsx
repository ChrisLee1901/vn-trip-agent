"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";

export type Health = { llm: { online: boolean; model: string | null }; live: boolean };

const POLL_MS = 30_000;

/** Poll /api/health; a failed poll counts as offline so the replay path stays open. */
export function useHealth(): [Health | null, () => void] {
  const [h, setH] = useState<Health | null>(null);
  const poll = useCallback(
    () =>
      void fetch("/api/health", { cache: "no-store" })
        .then((r) => r.json() as Promise<Health>)
        .catch(() => ({ llm: { online: false, model: null }, live: false }))
        .then(setH),
    [],
  );
  useEffect(() => {
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [poll]);
  return [h, poll];
}

export function StatusBadge({ health }: { health: Health | null }) {
  const t = useTranslations("status");
  if (!health) return null;
  const { online, model } = health.llm;
  const [key, dot] = !online
    ? (["asleep", "bg-muted-foreground"] as const)
    : health.live
      ? (["awake", "bg-success"] as const)
      : (["locked", "bg-stamp"] as const);
  return (
    <Badge
      variant="outline"
      data-testid="status-badge"
      data-status={key}
      className="animate-stamp-in gap-2 rounded-full"
    >
      <span aria-hidden className={`size-2 rounded-full ${dot}`} />
      {t(key, { model: model ?? "" })}
    </Badge>
  );
}
