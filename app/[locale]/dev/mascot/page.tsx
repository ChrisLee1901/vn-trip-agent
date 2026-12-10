import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Swallow } from "@/components/mascot/Swallow";
import type { MascotState } from "@/components/mascot/states";

export const dynamic = "force-dynamic"; // read ALLOW_LOCAL_LLM at request time, not build time

const states = ["idle", "thinking", "tool", "success", "error", "sleeping"];

export default function MascotHarness({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ state?: string }>;
}) {
  // Test harness for e2e: not shipped to real visitors.
  if (process.env.ALLOW_LOCAL_LLM !== "1") notFound();
  setRequestLocale(use(params).locale);
  const t = useTranslations("home");
  const { state = "tool" } = use(searchParams);
  return (
    <main>
      <h1>{t("title")}</h1>
      <Swallow state={(states.includes(state) ? state : "tool") as MascotState} />
    </main>
  );
}
