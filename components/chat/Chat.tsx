"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { ArrowUpRight, Send } from "lucide-react";
import { nanoid } from "nanoid";
import { useTranslations } from "next-intl";
import { type FormEvent, Fragment, useMemo, useRef, useState } from "react";
import { Conversation, ConversationContent } from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import { Swallow } from "@/components/mascot/Swallow";
import { mascotStateFrom } from "@/components/mascot/states";
import { CostCard } from "@/components/trip/CostCard";
import { DayTabs } from "@/components/trip/DayTabs";
import { DiffView } from "@/components/trip/DiffView";
import { PlanStatusBanner } from "@/components/trip/PlanStatusBanner";
import { ShareButton } from "@/components/trip/ShareButton";
import { TripSelection } from "@/components/trip/selection";
import { lintSummary, renderSummary, renderTitle } from "@/components/trip/summary";
import { Timeline } from "@/components/trip/Timeline";
import { WebDigestPanel } from "@/components/trip/WebDigestPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { TripUIMessage } from "@/lib/agent/agent";
import { diffItinerary } from "@/lib/trip/diff";
import type { Itinerary } from "@/lib/trip/schema";
import { verifyCitations } from "@/lib/web/verify";
import { LiveUnlock } from "./LiveUnlock";
import { ReplayPicker } from "./ReplayPicker";
import { RouteArt } from "./RouteArt";
import { StatusBadge, useHealth } from "./StatusBadge";
import { ToolStep } from "./ToolStep";

type Part = TripUIMessage["parts"][number];
type SubmitPart = Extract<Part, { type: "tool-submit_itinerary"; state: "output-available" }>;

const isTool = (p: Part): p is Extract<Part, { type: `tool-${string}` }> =>
  p.type.startsWith("tool-");
const isStatus = (p: Part): p is Extract<Part, { type: "data-plan-status" }> =>
  p.type === "data-plan-status";
const isSubmitDone = (p: Part): p is SubmitPart =>
  p.type === "tool-submit_itinerary" &&
  p.state === "output-available" &&
  !("error" in (p.output as object));

/** Server error body `{error: code}` or a mid-stream error text: both reduce to a code. */
const errorCode = (e: Error) => {
  try {
    const j = JSON.parse(e.message);
    if (typeof j?.error === "string") return j.error as string;
  } catch {}
  return e.message;
};

export function Chat({ locale }: { locale: "vi" | "en" }) {
  const t = useTranslations();
  const [chatId] = useState(() => nanoid());
  const [health, refreshHealth] = useHealth();
  const [replayId, setReplayId] = useState<string | null>(null);
  const replayRef = useRef<string | null>(null);
  const [text, setText] = useState("");
  // Replan: the itinerary being replaced rides in the next request; `choice` decides which one shows.
  const replanRef = useRef<Itinerary | null>(null);
  const [base, setBase] = useState<Itinerary | null>(null);
  const [choice, setChoice] = useState<"pending" | "keep" | "revert">("pending");

  // One transport: live POST by default, GET replay stream while a replay is selected.
  const transport = useMemo(
    () =>
      new DefaultChatTransport<TripUIMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: {
            id,
            messages,
            locale,
            ...(replanRef.current
              ? { mode: "replan", itinerary: replanRef.current }
              : { mode: "plan" }),
          },
        }),
        // One-shot: a replay GET is used once, later sends go live again.
        fetch: (input, init) => {
          const id = replayRef.current;
          replayRef.current = null;
          replanRef.current = null;
          return id
            ? fetch(`/api/replay/${id}`, { signal: init?.signal, cache: "no-store" })
            : fetch(input, init);
        },
      }),
    [locale],
  );
  const { messages, status, error, sendMessage, setMessages, clearError } = useChat<TripUIMessage>({
    id: chatId,
    transport,
  });

  const select = (id: string | null) => {
    replayRef.current = id;
    setReplayId(id);
  };
  const send = (v: string) => {
    window.scrollTo(0, 0); // the mascot and the answer start at the top, not where the chip was
    select(null);
    setBase(null);
    void sendMessage({ text: v });
  };
  const replan = (it: Itinerary) => {
    replanRef.current = it;
    send(t("chat.replanMessage"));
    setBase(it);
    setChoice("pending");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setText("");
    send(v);
  };
  const replay = (id: string, label: string) => {
    window.scrollTo(0, 0);
    select(id);
    clearError?.();
    setMessages([]);
    void sendMessage({ text: label });
  };

  const online = health?.llm.online ?? false;
  const canChat = online && !!health?.live;
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const lastPart = last?.parts.at(-1);
  // The card is built from ONE assistant message: the last one, and only once it has its own
  // data-plan-status. A newer turn never shows under an older turn's status (false-valid = 0).
  const planMsg = last?.role === "assistant" && last.parts.some(isStatus) ? last : undefined;
  const parts = planMsg?.parts ?? [];
  const planStatus = parts.filter(isStatus).at(-1)?.data;
  // The very last submit decides: a failed later submit means no itinerary, same as the server.
  const lastSubmit = parts.filter((p) => p.type === "tool-submit_itinerary").at(-1);
  const submitted = lastSubmit && isSubmitDone(lastSubmit) ? lastSubmit : null;
  const rate = parts
    .flatMap((p) =>
      p.type === "tool-convert_currency" &&
      p.state === "output-available" &&
      "rate" in p.output &&
      p.input.from.toUpperCase() === "VND" &&
      p.input.to.toUpperCase() === "USD"
        ? [p.output.rate]
        : [],
    )
    .at(-1);
  const modelText = parts
    .flatMap((p) => (p.type === "text" ? [p.text] : []))
    .join("\n")
    .trim();
  // Citations [S#] must exist in a digest this turn; digits are only allowed inside them (lint runs without).
  const sources = parts.flatMap((p) =>
    p.type === "tool-web_digest" && p.state === "output-available" && !("error" in p.output)
      ? p.output.sources
      : [],
  );
  const citedText = verifyCitations(modelText, { sources });
  const mascot = mascotStateFrom({
    llmOnline: online || replayId !== null || status === "error",
    chatStatus: status,
    lastPartType: lastPart?.type,
    // Only the server-computed plan status may mean success (false-valid = 0).
    lastSubmitOk:
      last?.role === "assistant" &&
      last.parts.some((p) => isStatus(p) && p.data.status === "valid") &&
      !busy,
  });
  const empty = messages.length === 0 && !busy;
  const mascotEl = <Swallow state={mascot} size={empty ? 200 : 160} greet={empty} />;
  const picker =
    (messages.length === 0 || !canChat) && !busy ? <ReplayPicker onPick={replay} /> : null;
  const code = error ? errorCode(error) : null;
  const errText = code && (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.llm_dropped"));
  const latest = submitted?.output.itinerary ?? null;
  // A new replan result differs from `base`; before any replan (or after the answer) `base` is not shown.
  const comparing = !!base && !!latest && latest !== base && choice === "pending" && !busy;
  const reverted = choice === "revert" && !!base;
  const itinerary = reverted && base ? base : latest;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 p-4 sm:p-6">
      {empty ? (
        <section className="grid items-center gap-8 pt-4 md:grid-cols-[1.15fr_1fr] md:pt-10">
          <div className="flex flex-col items-start gap-5">
            <div className="animate-rise">
              <StatusBadge health={health} />
            </div>
            <h1
              className="animate-rise text-balance font-display text-4xl leading-[1.15] md:text-5xl"
              style={{ animationDelay: "80ms" }}
            >
              {t("home.title")}
            </h1>
            <p
              className="animate-rise max-w-[52ch] text-ink-muted text-lg"
              style={{ animationDelay: "160ms" }}
            >
              {t("home.tagline")}
            </p>
          </div>
          <div
            className="animate-rise relative mx-auto aspect-[330/230] w-full max-w-sm rounded-stamp border border-line bg-card"
            style={{ animationDelay: "120ms" }}
          >
            <div
              aria-hidden
              className="absolute inset-2 rounded-stamp border border-dashed border-line/70"
            />
            <div className="absolute inset-x-4 top-6 bottom-3 opacity-50">
              <RouteArt />
            </div>
            <div className="absolute inset-0 grid place-items-center">{mascotEl}</div>
          </div>
        </section>
      ) : (
        <header className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col items-start gap-3">
            <h1 className="text-balance font-display text-2xl sm:text-3xl">{t("home.title")}</h1>
            <StatusBadge health={health} />
          </div>
          {/* Big companion beside the title: its state is the first thing the eye lands on. */}
          <div aria-hidden className="flex shrink-0 flex-col items-center">
            <div className="max-sm:scale-75 max-sm:origin-top-right">{mascotEl}</div>
            <span className="-mt-3 rounded-full border border-line bg-card px-3 py-1 text-xs sm:text-sm max-sm:-mt-9">
              {t(`mascot.${mascot}`)}
            </span>
          </div>
        </header>
      )}
      <span aria-live="polite" className="sr-only">
        {t(`mascot.${mascot}`)}
      </span>
      {busy && <Spinner aria-label={t("mascot.thinking")} />}

      {!empty && (
        <Conversation className="min-h-64 flex-1">
          <ConversationContent>
            {messages.map((m) => (
              <Message key={m.id} from={m.role}>
                <MessageContent>
                  {m.parts.map((p, i) =>
                    m.role === "user" && p.type === "text" ? (
                      // biome-ignore lint/suspicious/noArrayIndexKey: parts have no id and never reorder
                      <p key={i}>{p.text}</p>
                    ) : m.role === "assistant" && isTool(p) ? (
                      <Fragment key={p.toolCallId}>
                        <ToolStep part={p} />
                        {p.type === "tool-web_digest" &&
                          p.state === "output-available" &&
                          !("error" in p.output) && <WebDigestPanel digest={p.output} />}
                      </Fragment>
                    ) : null,
                  )}
                </MessageContent>
              </Message>
            ))}
            {planStatus && (
              <section
                data-testid="itinerary-card"
                className="flex flex-col gap-4 rounded-stamp border border-line bg-card p-4"
              >
                {itinerary && (
                  <h2 className="font-display text-xl">
                    {lintSummary(itinerary.title, itinerary)
                      ? itinerary.title
                      : renderTitle(itinerary, locale)}
                  </h2>
                )}
                {/* After a revert, status/violations/cost belong to the new plan: hide them (status only from finalizePlan). */}
                {!reverted && (
                  <PlanStatusBanner
                    status={planStatus.status}
                    violations={planStatus.violations}
                    itinerary={itinerary}
                    onAsk={send}
                  />
                )}
                {itinerary && (
                  <>
                    <div data-testid="summary" className="text-sm">
                      {modelText && lintSummary(citedText.replace(/\[S\d+\]/g, ""), itinerary) ? (
                        <p>{citedText}</p>
                      ) : (
                        renderSummary(itinerary, locale).map((l) => <p key={l}>{l}</p>)
                      )}
                    </div>
                    <TripSelection>
                      <DayTabs itinerary={itinerary} />
                      <Timeline
                        itinerary={itinerary}
                        violations={reverted ? [] : planStatus.violations}
                        estimatedPoiIds={reverted ? [] : planStatus.estimatedPoiIds}
                        highlight={comparing && base ? diffItinerary(base, itinerary) : undefined}
                      />
                    </TripSelection>
                    {comparing && base && (
                      <DiffView
                        before={base}
                        after={itinerary}
                        onKeep={() => setChoice("keep")}
                        onRevert={() => setChoice("revert")}
                      />
                    )}
                    {!busy && (
                      <Button
                        variant="outline"
                        className="self-start"
                        onClick={() => replan(itinerary)}
                      >
                        {t("chat.replan")}
                      </Button>
                    )}
                    {/* Shared page has no status banner, so only a valid plan is shareable. */}
                    {!busy && !reverted && planStatus.status === "valid" && (
                      <ShareButton itinerary={itinerary} />
                    )}
                    {!reverted && (
                      <CostCard
                        total={submitted?.output.totalCostVnd ?? 0}
                        budget={itinerary.budgetVnd}
                        usd={
                          rate !== undefined
                            ? (submitted?.output.totalCostVnd ?? 0) * rate
                            : undefined
                        }
                      />
                    )}
                  </>
                )}
              </section>
            )}
          </ConversationContent>
        </Conversation>
      )}

      {errText && (
        <div role="alert" className="flex flex-col items-start gap-2 text-danger">
          <p>{errText}</p>
          <Button variant="outline" onClick={() => replay("demo-da-lat", t("replay.demo-da-lat"))}>
            {t("chat.viewSample")}
          </Button>
        </div>
      )}
      {last?.parts.some((p) => p.type === "data-continue") && !busy && (
        <Button className="self-start" onClick={() => send(t("chat.continueMessage"))}>
          {t("chat.continue")}
        </Button>
      )}
      {health && !online && <p className="text-muted-foreground text-sm">{t("chat.locked")}</p>}
      {online && !health?.live && <LiveUnlock onUnlocked={refreshHealth} />}
      {empty && !canChat && picker}
      {empty && (
        <section className="flex flex-col gap-3">
          <h2 className="text-ink-muted text-sm">{t("home.suggestionsLabel")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["s1", "s2", "s3"] as const).map((k, i) => (
              <Button
                key={k}
                variant="outline"
                className="animate-rise group h-auto flex-col items-start justify-between gap-4 whitespace-normal rounded-stamp bg-card p-4 text-left text-sm leading-relaxed transition-all duration-200 hover:-translate-y-1 hover:rotate-[-0.6deg] hover:border-sea hover:bg-card disabled:hover:translate-y-0 disabled:hover:rotate-0"
                style={{ animationDelay: `${240 + i * 90}ms` }}
                disabled={!canChat}
                onClick={() => send(t(`home.${k}`))}
              >
                <span aria-hidden className="font-display text-sun text-xl">
                  0{i + 1}
                </span>
                <span className="text-base">{t(`home.${k}`)}</span>
                <ArrowUpRight
                  aria-hidden
                  className="self-end text-sea transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </Button>
            ))}
          </div>
        </section>
      )}
      {!(empty && !canChat) && picker}

      <form
        onSubmit={submit}
        className={`z-10 flex items-center gap-2 rounded-xl border border-line bg-card p-2 transition-colors focus-within:border-sea ${empty ? "" : "sticky bottom-3"}`}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!canChat || busy}
          placeholder={t("chat.placeholder")}
          aria-label={t("chat.placeholder")}
          className="h-10 border-0 bg-transparent px-3 text-base focus-visible:ring-0 dark:bg-transparent"
        />
        <Button
          type="submit"
          size="lg"
          className="h-10 gap-2 px-4 transition-transform hover:-translate-y-0.5 active:translate-y-0"
          disabled={!canChat || busy}
        >
          {t("chat.send")}
          <Send aria-hidden />
        </Button>
      </form>
    </main>
  );
}
