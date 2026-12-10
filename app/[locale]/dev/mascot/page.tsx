import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Swallow } from "@/components/mascot/Swallow";
import type { MascotState } from "@/components/mascot/states";

const states = ["idle", "thinking", "tool", "success", "error", "sleeping"];

export default function Home({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ state?: string }>;
}) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("home");
  const { state = "tool" } = use(searchParams);
  return (
    <main>
      <h1>{t("title")}</h1>
      {/* tạm: chỗ gắn mascot cho e2e, Task 4.x sẽ thay bằng UI thật */}
      <Swallow state={(states.includes(state) ? state : "tool") as MascotState} />
    </main>
  );
}
