import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { loadTrip } from "@/lib/share";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Law 6: no runtime fetch. A bundled font covers Vietnamese glyphs; the mascot is inline SVG (no emoji).
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const [it, font] = await Promise.all([
    loadTrip((await params).id),
    readFile(join(process.cwd(), "assets/fonts/BeVietnamPro-SemiBold.ttf")),
  ]);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        background: "#f6f1e7",
        color: "#1d2b3a",
        fontFamily: "Be Vietnam Pro",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", fontSize: 40 }}>
        <svg
          width="72"
          height="72"
          viewBox="0 0 96 96"
          fill="none"
          stroke="#1d2b3a"
          strokeWidth="3"
        >
          <title>Én</title>
          <path d="M20 52C20 36 36 30 52 34C64 37 72 46 70 56C64 64 36 68 20 52Z" />
          <path d="M42 38C46 24 58 16 74 14C70 28 62 36 52 42" />
          <path d="M20 52L6 66L26 60M6 66L10 76" />
        </svg>
        <div style={{ marginLeft: 16 }}>Én</div>
      </div>
      <div style={{ fontSize: 76, marginTop: 24 }}>{it?.title ?? "Én"}</div>
    </div>,
    { ...size, fonts: [{ name: "Be Vietnam Pro", data: font, weight: 600, style: "normal" }] },
  );
}
