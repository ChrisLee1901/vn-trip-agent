import { useTranslations } from "next-intl";
import type { WebDigest } from "@/lib/web/types";

/** Text-only: quote và claim là JSX text; link [S#] dựng từ `sources` do server trả, không bao giờ từ text model. */
export function WebDigestPanel({
  digest,
}: {
  digest: Pick<WebDigest, "builtAt" | "sources" | "notes">;
}) {
  const t = useTranslations("webDigest");
  const date = new Date(digest.builtAt).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  return (
    <section
      data-testid="web-digest"
      className="flex flex-col gap-3 rounded-stamp border border-line bg-card p-4 text-sm"
    >
      <h3 className="font-medium">{t("title", { date })}</h3>
      <ul className="flex flex-col gap-3">
        {digest.notes.map((n, i) => {
          const src = digest.sources.find((s) => s.id === n.sourceId);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: notes are static and never reorder
            <li key={i} data-testid="web-note" className="flex flex-col gap-1">
              <p>{n.claim}</p>
              <blockquote className="border-line border-l-2 pl-3 text-muted-foreground">
                {n.quote}
              </blockquote>
              {src && /^https?:\/\//.test(src.url) ? (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="self-start text-sea underline"
                >
                  [{src.id}] {src.domain}
                </a>
              ) : (
                <span className="text-muted-foreground">[{n.sourceId}]</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground text-xs">{t("credit")}</p>
    </section>
  );
}
