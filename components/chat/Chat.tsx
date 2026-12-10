"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { nanoid } from "nanoid";
import { useTranslations } from "next-intl";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { Conversation, ConversationContent } from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import { Swallow } from "@/components/mascot/Swallow";
import { mascotStateFrom } from "@/components/mascot/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { TripUIMessage } from "@/lib/agent/agent";
import { LiveUnlock } from "./LiveUnlock";
import { ReplayPicker } from "./ReplayPicker";
import { StatusBadge, useHealth } from "./StatusBadge";
import { ToolStep } from "./ToolStep";

type Part = TripUIMessage["parts"][number];
type SubmitPart = Extract<Part, { type: "tool-submit_itinerary"; state: "output-available" }>;

const isTool = (p: Part): p is Extract<Part, { type: `tool-${string}` }> =>
  p.type.startsWith("tool-");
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

  // One transport: live POST by default, GET replay stream while a replay is selected.
  const transport = useMemo(
    () =>
      new DefaultChatTransport<TripUIMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: { id, messages, locale, mode: "plan" },
        }),
        fetch: (input, init) =>
          replayRef.current
            ? fetch(`/api/replay/${replayRef.current}`, { signal: init?.signal, cache: "no-store" })
            : fetch(input, init),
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    select(null);
    setText("");
    void sendMessage({ text: v });
  };
  const replay = (id: string, label: string) => {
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
  const submitted = messages
    .flatMap((m) => m.parts)
    .filter(isSubmitDone)
    .at(-1);
  const mascot = mascotStateFrom({
    llmOnline: online || replayId !== null || status === "error",
    chatStatus: status,
    lastPartType: lastPart?.type,
    lastSubmitOk: last?.role === "assistant" && last.parts.some(isSubmitDone) && !busy,
  });
  const code = error ? errorCode(error) : null;
  const errText = code && (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.llm_dropped"));
  const itinerary = submitted?.output.itinerary;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl">{t("home.title")}</h1>
        <StatusBadge health={health} />
      </header>
      <div className="flex items-center gap-3">
        <Swallow state={mascot} size={72} />
        {busy && <Spinner aria-label={t("mascot.thinking")} />}
      </div>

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
                    <ToolStep key={p.toolCallId} part={p} />
                  ) : null,
                )}
              </MessageContent>
            </Message>
          ))}
          {itinerary && (
            <section
              data-testid="itinerary-card"
              className="rounded-stamp border border-line bg-card p-4"
            >
              <h2 className="font-display text-xl">{itinerary.title}</h2>
              <p className="text-muted-foreground text-sm">
                {t("chat.days", { count: itinerary.days.length })}
              </p>
            </section>
          )}
        </ConversationContent>
      </Conversation>

      {errText && (
        <div role="alert" className="flex flex-col items-start gap-2 text-danger">
          <p>{errText}</p>
          <Button variant="outline" onClick={() => replay("demo-da-lat", t("replay.demo-da-lat"))}>
            {t("chat.viewSample")}
          </Button>
        </div>
      )}
      {last?.parts.some((p) => p.type === "data-continue") && !busy && (
        <Button
          className="self-start"
          onClick={() => void sendMessage({ text: t("chat.continueMessage") })}
        >
          {t("chat.continue")}
        </Button>
      )}
      {health && !online && <p className="text-muted-foreground text-sm">{t("chat.locked")}</p>}
      {online && !health?.live && <LiveUnlock onUnlocked={refreshHealth} />}
      {(messages.length === 0 || !canChat) && !busy && <ReplayPicker onPick={replay} />}

      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!canChat || busy}
          placeholder={t("chat.placeholder")}
          aria-label={t("chat.placeholder")}
        />
        <Button type="submit" disabled={!canChat || busy}>
          {t("chat.send")}
        </Button>
      </form>
    </main>
  );
}
