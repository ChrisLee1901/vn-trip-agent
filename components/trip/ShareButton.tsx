"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Itinerary } from "@/lib/trip/schema";

export function ShareButton({ itinerary }: { itinerary: Itinerary }) {
  const t = useTranslations();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips?locale=${locale}`, {
        method: "POST",
        body: JSON.stringify(itinerary),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) setUrl(j.url);
      else setError(t.has(`errors.${j.error}`) ? t(`errors.${j.error}`) : t("errors.network"));
    } catch {
      setError(t("errors.network"));
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="outline" disabled={busy} onClick={share}>
        {t("share.button")}
      </Button>
      {url && (
        <Input
          data-testid="share-url"
          readOnly
          value={url}
          aria-label={t("share.linkLabel")}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
