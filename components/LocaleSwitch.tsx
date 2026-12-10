"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

export function LocaleSwitch() {
  const t = useTranslations("footer");
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t("language")} className="flex gap-2">
      {(["vi", "en"] as const).map((l) => (
        <Link
          key={l}
          href={pathname}
          locale={l}
          lang={l}
          aria-current={l === locale ? "true" : undefined}
          className={l === locale ? "font-semibold underline" : "text-sea underline"}
        >
          {l.toUpperCase()}
        </Link>
      ))}
    </nav>
  );
}
