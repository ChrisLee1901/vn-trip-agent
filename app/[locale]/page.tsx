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
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        <h2 className="font-display text-2xl">{t("howTitle")}</h2>
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          {steps.map((s) => (
            <li key={s} className="max-w-[68ch]">
              {t(s)}
            </li>
          ))}
        </ol>
        <p className="text-ink-muted text-sm">{t("offline")}</p>
      </section>
    </>
  );
}
