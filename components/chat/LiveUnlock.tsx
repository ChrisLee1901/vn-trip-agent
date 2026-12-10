"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LiveUnlock({ onUnlocked }: { onUnlocked: () => void }) {
  const t = useTranslations();
  const [err, setErr] = useState<string | null>(null);
  const [passcode, setPasscode] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setErr(null);
    const r = await fetch("/api/live/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    }).catch(() => null);
    setPending(false);
    if (r?.ok) return onUnlocked();
    const code = r ? ((await r.json().catch(() => null))?.error as string | undefined) : undefined;
    setErr(code && t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.network"));
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" aria-label={t("unlock.title")}>
      <p className="font-medium">{t("unlock.title")}</p>
      <div className="flex gap-2">
        <Input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder={t("unlock.passcode")}
          aria-label={t("unlock.passcode")}
          autoComplete="off"
        />
        <Button type="submit" disabled={pending}>
          {t("unlock.submit")}
        </Button>
      </div>
      {err && (
        <p key={err} role="alert" className="animate-shake text-danger text-sm">
          {err}
        </p>
      )}
    </form>
  );
}
