"use client";

import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

// shortcut: danh sách cố định, khi thêm recording thì thêm id vào đây và key replay.<id>.
export const REPLAYS = [
  "demo-da-lat",
  "demo-ha-noi-sa-pa",
  "demo-hue-da-nang-hoi-an",
  "demo-tet-ho-chi-minh",
  "demo-hoi-an-mua",
];

export function ReplayPicker({ onPick }: { onPick: (id: string, label: string) => void }) {
  const t = useTranslations("replay");
  return (
    <section data-testid="replay-picker" className="flex flex-col gap-3">
      <h2 className="font-display text-xl">{t("title")}</h2>
      <div className="flex flex-wrap gap-2">
        {REPLAYS.map((id, i) => (
          <Button
            key={id}
            variant="outline"
            size="lg"
            className="animate-rise h-9 gap-2 rounded-full bg-card px-4 text-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-sea hover:bg-card"
            style={{ animationDelay: `${500 + i * 70}ms` }}
            onClick={() => onPick(id, t(id))}
          >
            <MapPin aria-hidden className="text-stamp" />
            {t(id)}
          </Button>
        ))}
      </div>
    </section>
  );
}
