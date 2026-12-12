"use client";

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
    <section data-testid="replay-picker" className="flex flex-col gap-2">
      <h2 className="font-display text-lg">{t("title")}</h2>
      <div className="flex flex-wrap gap-2">
        {REPLAYS.map((id) => (
          <Button key={id} variant="outline" onClick={() => onPick(id, t(id))}>
            {t(id)}
          </Button>
        ))}
      </div>
    </section>
  );
}
