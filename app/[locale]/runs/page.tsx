import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { readEvalLatest } from "@/lib/eval-latest";
import { listRecordings } from "@/lib/replay/load";

export default async function Runs({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("runs");
  const ta = await getTranslations("about");
  const [recs, result] = await Promise.all([listRecordings(), readEvalLatest()]);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4">
      <h1 className="font-display text-3xl">{t("title")}</h1>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl">{t("recordings")}</h2>
        <ul className="flex flex-col gap-2">
          {recs.map((r) => (
            <li key={r.id} className="rounded-stamp border border-line bg-card p-3">
              <Link href={`/runs/${r.id}`} className="text-sea underline">
                {r.title[locale === "en" ? "en" : "vi"]}
              </Link>
              <p className="text-ink-muted text-sm">
                {r.model} · {r.metrics.toolCalls} {t("toolCalls")} · {r.metrics.latencyMs} ms
              </p>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl">{t("evalTitle")}</h2>
        {result ? (
          <table className="w-full text-left text-sm">
            <tbody>
              {Object.entries(result.metrics).map(([k, v]) => (
                <tr key={k} className="border-line border-b">
                  <td className="py-1">{ta.has(`metrics.${k}`) ? ta(`metrics.${k}`) : k}</td>
                  <td className="py-1">{Math.round(v * 1000) / 1000}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p data-testid="eval-pending" className="text-ink-muted">
            {t("evalPending")}
          </p>
        )}
      </section>
    </main>
  );
}
