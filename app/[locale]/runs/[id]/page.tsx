import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TraceTable } from "@/components/runs/TraceTable";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { listRecordings } from "@/lib/replay/load";
import { summarizeRecording } from "@/lib/replay/summarize";

export const dynamicParams = false;

export async function generateStaticParams() {
  const recs = await listRecordings();
  return routing.locales.flatMap((locale) => recs.map((r) => ({ locale, id: r.id })));
}

export default async function Run({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const rec = (await listRecordings()).find((r) => r.id === id);
  if (!rec) notFound();
  const t = await getTranslations("runs");
  const { steps, totals } = summarizeRecording(rec);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="font-display text-3xl">{rec.title[locale === "en" ? "en" : "vi"]}</h1>
      <p className="text-ink-muted text-sm">
        {rec.model} · {totals.steps} {t("steps")} · {totals.latencyMs} ms · {t("tokens")}:{" "}
        {totals.inputTokens} / {totals.outputTokens}
      </p>
      <TraceTable
        steps={steps}
        totalMs={totals.latencyMs}
        labels={{
          duration: t("duration"),
          input: t("input"),
          output: t("output"),
        }}
      />
      {/* Replays start from the sample-trip picker on the home page; there is no deep-link param. */}
      <Link href="/" className="w-fit rounded-stamp bg-primary px-4 py-2 text-primary-foreground">
        {t("replay")}
      </Link>
      <Link href="/runs" className="text-sea underline">
        {t("back")}
      </Link>
    </main>
  );
}
