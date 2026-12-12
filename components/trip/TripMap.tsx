"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import MapGL, { Layer, type MapRef, Marker, Source } from "react-map-gl/maplibre";
import { getPoi } from "@/lib/data";
import type { Itinerary } from "@/lib/trip/schema";

// maplibre-gl 6 finds its worker with new URL(..., import.meta.url); inside the bundle that resolves to the
// page URL, so the worker loads HTML and tiles never draw. Pointing at the emitted asset fixes it.
// shortcut: relies on the node_modules path, update if maplibre-gl moves the worker file.
if (typeof window !== "undefined") {
  setWorkerUrl(
    new URL("../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href,
  );
}

const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors · <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>';
const DRAW_MS = 900;

type Pt = { id: string; lng: number; lat: number };

/** Prefix of the polyline covering `t` (0..1) of its length, measured per vertex (shortcut: equal spacing, not geodesic). */
function partial(pts: Pt[], t: number): [number, number][] {
  const c = pts.map((p): [number, number] => [p.lng, p.lat]);
  if (t >= 1 || c.length < 2) return c;
  const f = t * (c.length - 1);
  const i = Math.floor(f);
  const [a, b] = [c[i], c[i + 1]];
  const r = f - i;
  return [...c.slice(0, i + 1), [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]];
}

export default function TripMap({
  itinerary,
  activeDay = 0,
}: {
  itinerary: Itinerary;
  activeDay?: number;
}) {
  const ref = useRef<MapRef>(null);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(1);
  const [failed, setFailed] = useState(false);
  const t = useTranslations();
  const locale = useLocale();

  const pts = useMemo(
    () =>
      (itinerary.days[activeDay]?.items ?? []).flatMap((it): Pt[] => {
        const p = getPoi(it.poiId);
        return p ? [{ id: it.poiId, lng: p.lon, lat: p.lat }] : [];
      }),
    [itinerary, activeDay],
  );

  const [seen, setSeen] = useState(pts);
  if (seen !== pts) {
    setSeen(pts);
    setProgress(0); // avoid one frame of the full route before the draw-in starts
  }

  // Fit + draw-in on day change; reduced motion: instant fit, no draw.
  useEffect(() => {
    const map = ref.current;
    if (!ready || !map || pts.length === 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (pts.length === 1) map.jumpTo({ center: [pts[0].lng, pts[0].lat], zoom: 14 });
    else {
      const lngs = pts.map((p) => p.lng);
      const lats = pts.map((p) => p.lat);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 48, duration: reduced ? 0 : 500, maxZoom: 15 },
      );
    }
    if (reduced) {
      setProgress(1);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / DRAW_MS)); // rAF timestamp can precede `start`
      setProgress(k);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pts, ready]);

  const line = useMemo(
    () => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: partial(pts, progress) },
    }),
    [pts, progress],
  );

  return (
    <section
      data-testid="trip-map"
      aria-label={t("trip.mapLabel")}
      className="h-72 overflow-hidden rounded-stamp border border-line"
    >
      <MapGL
        ref={ref}
        mapStyle={STYLE}
        initialViewState={{ longitude: 108.2, latitude: 16, zoom: 4.5 }}
        attributionControl={{ customAttribution: ATTRIBUTION }}
        onLoad={() => setReady(true)}
        // Tiles are external: a failed style must not unmount the DOM markers.
        onError={() => {
          setFailed(true);
          setReady(true);
        }}
      >
        {pts.length > 1 && (
          <Source id="route" type="geojson" data={line}>
            <Layer
              id="route-line"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{ "line-color": "#1b6a72", "line-width": 3, "line-opacity": 0.85 }}
            />
          </Source>
        )}
        {pts.map((p, i) => (
          <Marker key={`${activeDay}:${p.id}`} longitude={p.lng} latitude={p.lat}>
            <span
              data-testid="poi-marker"
              data-poi-id={p.id}
              className="grid size-7 place-items-center rounded-full border-2 border-card bg-sea font-mono text-xs text-paper"
            >
              {i + 1}
            </span>
          </Marker>
        ))}
      </MapGL>
      {/* text alternative to the canvas; <ul> not <ol> so it stays out of the timeline lists */}
      <ul className="sr-only">
        {pts.map((p, i) => {
          const poi = getPoi(p.id);
          return (
            <li key={p.id}>
              {i + 1}. {poi ? (locale === "vi" ? poi.nameVi : poi.nameEn) : p.id}
            </li>
          );
        })}
      </ul>
      {failed && (
        <p className="px-3 py-1 text-muted-foreground text-xs">{t("trip.mapUnavailable")}</p>
      )}
    </section>
  );
}
