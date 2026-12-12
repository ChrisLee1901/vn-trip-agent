import { getTranslations, setRequestLocale } from "next-intl/server";
import { Chat } from "@/components/chat/Chat";

const steps = ["howTool", "howValidator", "howFix"] as const;

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  return (
    <>
      <Chat locale={locale === "en" ? "en" : "vi"} />
      <section className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 pb-12 sm:p-6">
        <h2 className="font-display text-3xl">{t("howTitle")}</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <li
              key={s}
              className="animate-rise flex flex-col gap-3 rounded-stamp border border-line bg-card p-5 text-sm leading-relaxed"
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <span aria-hidden className="font-display text-3xl text-stamp">
                {i + 1}
              </span>
              {t(s)}
            </li>
          ))}
        </ol>
        <p className="border-sea border-l-2 pl-4 text-ink-muted text-sm">{t("offline")}</p>
      </section>
    </>
  );
}
