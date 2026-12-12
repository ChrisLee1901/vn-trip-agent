import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { CostCard } from "@/components/trip/CostCard";
import { DayTabs } from "@/components/trip/DayTabs";
import { TripSelection } from "@/components/trip/selection";
import { Timeline } from "@/components/trip/Timeline";
import { loadTrip } from "@/lib/share";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const it = await loadTrip(id);
  return { title: it?.title };
}

// Content comes from user-posted JSON: rendered as React text only, never as HTML.
export default async function SharedTrip({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const it = await loadTrip(id);
  if (!it) notFound();
  const total = it.days.reduce(
    (s, d) => s + (d.legIn?.costVnd ?? 0) + d.items.reduce((a, i) => a + i.costVnd, 0),
    0,
  );
  return (
    <main data-testid="shared-trip" className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="font-display text-3xl">{it.title}</h1>
      <TripSelection>
        <DayTabs itinerary={it} />
        <Timeline itinerary={it} headingLevel={2} />
      </TripSelection>
      <CostCard total={total} budget={it.budgetVnd} />
    </main>
  );
}
