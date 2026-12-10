import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitch } from "./LocaleSwitch";

const sources = [
  ["OpenStreetMap", "https://www.openstreetmap.org/copyright"],
  ["OpenFreeMap", "https://openfreemap.org"],
  ["Open-Meteo", "https://open-meteo.com"],
  ["ExchangeRate-API", "https://www.exchangerate-api.com"],
  ["Wikimedia", "https://commons.wikimedia.org"],
] as const;

export async function SiteFooter() {
  const t = await getTranslations("footer");
  return (
    <footer className="mx-auto flex w-full max-w-3xl flex-col gap-3 border-line border-t p-4 text-ink-muted text-sm">
      <p>
        {t("data")}:{" "}
        {sources.map(([name, url], i) => (
          <span key={name}>
            {i > 0 && ", "}
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-sea underline">
              {name}
            </a>
          </span>
        ))}
        .
      </p>
      <p>{t("note")}</p>
      <div className="flex items-center justify-between gap-3">
        <Link href="/about" className="text-sea underline">
          {t("about")}
        </Link>
        <LocaleSwitch />
      </div>
    </footer>
  );
}
