"use client";

import type { ToolUIPart } from "ai";
import {
  CalendarDaysIcon,
  ClipboardCheckIcon,
  CloudSunIcon,
  CoinsIcon,
  GlobeIcon,
  MapPinIcon,
  RouteIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

const icons: Record<string, ComponentType<{ className?: string }>> = {
  search_places: MapPinIcon,
  get_weather: CloudSunIcon,
  get_travel: RouteIcon,
  convert_currency: CoinsIcon,
  get_holidays: CalendarDaysIcon,
  submit_itinerary: ClipboardCheckIcon,
  web_digest: GlobeIcon,
};

// biome-ignore lint/suspicious/noExplicitAny: tool outputs are typed per tool, only a few fields are read here
type Out = Record<string, any>;

export function ToolStep({ part }: { part: ToolUIPart }) {
  const t = useTranslations();
  const locale = useLocale();
  const name = part.type.slice("tool-".length);
  const Icon = icons[name] ?? MapPinIcon;
  const label = t.has(`tool.${name}`) ? t(`tool.${name}`) : t("tool.unknown");
  const out = (part.state === "output-available" ? part.output : undefined) as Out | undefined;
  const failed = part.state === "output-error" || (out && "error" in out);

  let body: string | null = null;
  if (failed) body = t("tool.failed");
  else if (out) {
    const n =
      out.places?.length ?? out.options?.length ?? out.holidays?.length ?? out.notes?.length;
    if (name === "get_weather")
      body = t(`weather.${out.source === "forecast" ? "forecast" : "climate"}`);
    else if (name === "convert_currency")
      body = `${Number(out.result).toLocaleString(locale)} ${String(part.input && (part.input as Out).to).toUpperCase()}`;
    else if (n !== undefined) body = t("tool.results", { count: n });
  }
  const running = part.state === "input-available";

  return (
    <div
      data-testid="tool-step"
      data-state={part.state}
      className={cn(
        "animate-fade-in flex items-center gap-3 rounded-md border bg-card px-3 py-2 text-sm",
        failed && "border-danger text-danger",
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="font-medium">{label}</span>
      {part.state === "input-streaming" && (
        <span aria-hidden className="animate-pulse-soft h-3 w-24 rounded-sm bg-surface" />
      )}
      {running && (
        <span className="animate-pulse-soft text-muted-foreground">
          {t("tool.calling", { name: label })}
        </span>
      )}
      {body && <span className="text-muted-foreground">{body}</span>}
    </div>
  );
}
