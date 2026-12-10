import { ImageResponse } from "next/og";
import { loadTrip } from "@/lib/share";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const it = await loadTrip((await params).id);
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
      }}
    >
      <div style={{ fontSize: 40 }}>Én 🐦</div>
      <div style={{ fontSize: 76, marginTop: 24 }}>{it?.title ?? "Én"}</div>
    </div>,
    size,
  );
}
