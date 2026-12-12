import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { loadTrip } from "@/lib/share";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Law 6: no runtime fetch. A bundled font covers Vietnamese glyphs; the mascot is a bundled SVG file (no emoji).
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const [it, font, mark] = await Promise.all([
    loadTrip((await params).id),
    readFile(join(process.cwd(), "assets/fonts/BeVietnamPro-SemiBold.ttf")),
    readFile(join(process.cwd(), "public/mascot/favicon.svg")),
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
        {/* biome-ignore lint/performance/noImgElement: satori renders plain <img>, no next/image */}
        <img
          alt="Én"
          width={96}
          height={96}
          src={`data:image/svg+xml;base64,${mark.toString("base64")}`}
        />
        <div style={{ marginLeft: 16 }}>Én</div>
      </div>
      <div style={{ fontSize: 76, marginTop: 24 }}>{it?.title ?? "Én"}</div>
    </div>,
    { ...size, fonts: [{ name: "Be Vietnam Pro", data: font, weight: 600, style: "normal" }] },
  );
}
