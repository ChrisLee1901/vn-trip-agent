import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { readEvalLatest } from "@/lib/eval-latest";
import architecture from "../../../docs/diagrams/architecture.svg";
import sketch from "../../../docs/diagrams/architecture-sketch.png";
import toolLoop from "../../../docs/diagrams/tool-loop.svg";

export default async function About({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("about");
  const result = await readEvalLatest();
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4">
      <h1 className="font-display text-3xl">{t("title")}</h1>
      <p className="max-w-[68ch]">{t("intro")}</p>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl">{t("archTitle")}</h2>
        <a href={sketch.src} target="_blank" rel="noreferrer">
          <Image src={sketch} alt={t("sketchAlt")} className="h-auto w-full" />
        </a>
        <Image src={architecture} alt={t("archAlt")} className="h-auto w-full" />
        <Image src={toolLoop} alt={t("loopAlt")} className="h-auto w-full" />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl">{t("evalTitle")}</h2>
        {result ? (
          <>
            <p className="text-ink-muted text-sm">
              {[t("evalMeta"), result.model, result.split].filter(Boolean).join(" · ")}
            </p>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-line border-b">
                  <th className="py-1">{t("evalMetric")}</th>
                  <th className="py-1">{t("evalValue")}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(result.metrics).map(([k, v]) => (
                  <tr key={k} className="border-line border-b">
                    <td className="py-1">{t.has(`metrics.${k}`) ? t(`metrics.${k}`) : k}</td>
                    <td className="py-1">{Math.round(v * 1000) / 1000}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p data-testid="eval-pending" className="text-ink-muted">
            {t("evalPending")}
          </p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl">{t("mcpTitle")}</h2>
        <p className="max-w-[68ch]">{t("mcpBody")}</p>
      </section>
      <Link href="/" className="text-sea underline">
        {t("back")}
      </Link>
    </main>
  );
}
