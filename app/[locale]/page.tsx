import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Swallow } from "@/components/mascot/Swallow";

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("home");
  return (
    <main>
      <h1>{t("title")}</h1>
      {/* tạm: chỗ gắn mascot cho e2e, Task 4.x sẽ thay bằng UI thật */}
      <Swallow state="tool" />
    </main>
  );
}
