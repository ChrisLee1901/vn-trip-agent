import { setRequestLocale } from "next-intl/server";
import { Chat } from "@/components/chat/Chat";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <Chat locale={locale === "en" ? "en" : "vi"} />;
}
