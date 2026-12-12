"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import MapGL, {
  FullscreenControl,
  Layer,
  type MapRef,
  Marker,
  NavigationControl,
  Popup,
  Source,
} from "react-map-gl/maplibre";
import { getPoi } from "@/lib/data";
import type { Itinerary } from "@/lib/trip/schema";
import { vnd } from "./format";
import { useSelection } from "./selection";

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
const SINGLE_ZOOM = 12.5;
const LAP_MS = 7000;

type Pt = {
  id: string;
  lng: number;
  lat: number;
  start: string;
  durationMin: number;
  costVnd: number;
};

const endTime = (start: string, min: number) => {
  const [h, m] = start.split(":").map(Number);
  const e = (h * 60 + m + min) % 1440;
  return `${String(Math.floor(e / 60)).padStart(2, "0")}:${String(e % 60).padStart(2, "0")}`;
};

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
  const [paused, setPaused] = useState(false); // WCAG 2.2.2: looping motion needs a pause control
  const { sel: shared, select } = useSelection();
  const sel = shared?.day === activeDay ? shared.poiId : null;
  const t = useTranslations();
  const locale = useLocale();

  const pts = useMemo(
    () =>
      (itinerary.days[activeDay]?.items ?? []).flatMap((it): Pt[] => {
        const p = getPoi(it.poiId);
        return p
          ? [
              {
                id: it.poiId,
                lng: p.lon,
                lat: p.lat,
                start: it.start,
                durationMin: it.durationMin,
                costVnd: it.costVnd,
              },
            ]
          : [];
      }),
    [itinerary, activeDay],
  );

  const [seen, setSeen] = useState(pts);
  if (seen !== pts) {
    setSeen(pts);
    setProgress(0); // avoid one frame of the full route before the draw-in starts
  }

  const fitRoute = (reduced: boolean) => {
    const map = ref.current;
    if (!map || pts.length === 0) return;
    // One place: a fixed city-scale zoom so streets and landmarks show; several: fit with room around the pins.
    if (pts.length === 1) map.jumpTo({ center: [pts[0].lng, pts[0].lat], zoom: SINGLE_ZOOM });
    else {
      const lngs = pts.map((p) => p.lng);
      const lats = pts.map((p) => p.lat);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 56, duration: reduced ? 0 : 500, maxZoom: 14 },
      );
    }
  };

  // Fit + draw-in on day change; reduced motion: instant fit, no draw.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fitRoute only reads pts, listed here
  useEffect(() => {
    if (!ready || pts.length === 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    fitRoute(reduced);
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

  // A dot travels the route once drawn, looping; written straight to the map source so React does not re-render per frame.
  // shortcut: constant 7 s lap regardless of route length, tune if long routes feel slow.
  useEffect(() => {
    const map = ref.current?.getMap();
    if (
      !ready ||
      failed ||
      paused ||
      pts.length < 2 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let raf = 0;
    const t0 = performance.now() + DRAW_MS;
    const tick = (now: number) => {
      const k = ((now - t0) / LAP_MS) % 1;
      const src = map?.getSource("dot") as { setData?: (d: unknown) => void } | undefined;
      if (k >= 0 && src?.setData) {
        const c = partial(pts, k);
        src.setData({
          type: "Feature",
          properties: {},
          geometry: { type: "Point", coordinates: c[c.length - 1] },
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      (map?.getSource("dot") as { setData?: (d: unknown) => void } | undefined)?.setData?.({
        type: "FeatureCollection",
        features: [],
      });
    };
  }, [pts, ready, failed, paused]);

  const name = (id: string) => {
    const poi = getPoi(id);
    return poi ? (locale === "vi" ? poi.nameVi : poi.nameEn) : id;
  };
  const selPt = pts.find((p) => p.id === sel);
  const selPoi = selPt && getPoi(selPt.id);

  // Seat the selected pin low so its popup opens above it inside the short map box (runs after the day fit).
  // biome-ignore lint/correctness/useExhaustiveDependencies: selPt is derived from shared + pts, both listed
  useEffect(() => {
    if (!ready || !selPt) return;
    ref.current?.easeTo({
      center: [selPt.lng, selPt.lat],
      offset: [0, 60],
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300,
    });
  }, [shared, pts, ready]);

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
      className="relative h-72 overflow-hidden rounded-stamp border border-line"
      onKeyDown={(e) => e.key === "Escape" && select(null)}
    >
      <MapGL
        ref={ref}
        mapStyle={STYLE}
        initialViewState={{ longitude: 108.2, latitude: 16, zoom: 4.5 }}
        attributionControl={{ customAttribution: ATTRIBUTION }}
        locale={{
          "NavigationControl.ZoomIn": t("trip.mapZoomIn"),
          "NavigationControl.ZoomOut": t("trip.mapZoomOut"),
          "FullscreenControl.Enter": t("trip.mapFullscreen"),
          "FullscreenControl.Exit": t("trip.mapExitFullscreen"),
          "Popup.Close": t("trip.mapClosePopup"),
        }}
        onClick={() => select(null)}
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
              id="route-casing"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{ "line-color": "#f6efe2", "line-width": 7, "line-opacity": 0.9 }}
            />
            <Layer
              id="route-line"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{ "line-color": "#1b6a72", "line-width": 3.5, "line-opacity": 0.95 }}
            />
          </Source>
        )}
        {pts.length > 1 && (
          <Source id="dot" type="geojson" data={{ type: "FeatureCollection", features: [] }}>
            <Layer
              id="dot-halo"
              type="circle"
              paint={{ "circle-radius": 9, "circle-color": "#1b6a72", "circle-opacity": 0.25 }}
            />
            <Layer
              id="dot-core"
              type="circle"
              paint={{
                "circle-radius": 4.5,
                "circle-color": "#f6efe2",
                "circle-stroke-color": "#1b6a72",
                "circle-stroke-width": 2,
              }}
            />
          </Source>
        )}
        <NavigationControl showCompass={false} position="top-right" />
        <FullscreenControl position="top-right" />
        {pts.map((p, i) => {
          const on = sel === p.id;
          return (
            <Marker
              key={`${activeDay}:${p.id}`}
              longitude={p.lng}
              latitude={p.lat}
              style={{ zIndex: on ? 2 : 1 }}
            >
              <div
                className={`relative motion-reduce:animate-none ${paused ? "" : "animate-pin-drop"}`}
                style={{ animationDelay: `${Math.min(i * 80, 640)}ms` }}
              >
                {on && !paused && (
                  <span
                    aria-hidden
                    className="absolute inset-0 animate-ping rounded-full bg-sea/50 motion-reduce:hidden"
                  />
                )}
                <button
                  type="button"
                  data-testid="poi-marker"
                  data-poi-id={p.id}
                  aria-label={`${i + 1}. ${name(p.id)}`}
                  aria-pressed={on}
                  onClick={(e) => {
                    e.stopPropagation();
                    select({ day: activeDay, poiId: p.id });
                  }}
                  className={`grid size-9 cursor-pointer place-items-center rounded-full border-2 font-mono text-sm shadow-md outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ink motion-reduce:transition-none ${on ? "scale-125 border-ink bg-ink text-paper" : "border-card bg-sea text-paper hover:scale-110 focus-visible:scale-110"}`}
                >
                  {i + 1}
                </button>
              </div>
            </Marker>
          );
        })}
        {selPt && (
          <Popup
            longitude={selPt.lng}
            latitude={selPt.lat}
            offset={26}
            closeOnClick={false}
            maxWidth="240px"
            className="trip-popup"
            onClose={() => select(null)}
          >
            <div className="flex flex-col gap-1 p-3 pr-8">
              <p className="font-medium text-sm">{name(selPt.id)}</p>
              <p className="text-sm">
                {selPt.start}–{endTime(selPt.start, selPt.durationMin)} ·{" "}
                {t("trip.mapDuration", { n: selPt.durationMin })}
              </p>
              <p className="text-sm">{vnd(selPt.costVnd)}</p>
              {selPoi && (
                <p className="text-ink-muted text-xs">{t(`trip.category.${selPoi.category}`)}</p>
              )}
            </div>
          </Popup>
        )}
      </MapGL>
      <div className="absolute top-2 left-2 flex gap-2">
        <button
          type="button"
          onClick={() => fitRoute(window.matchMedia("(prefers-reduced-motion: reduce)").matches)}
          className="rounded-md border border-line bg-card px-2.5 py-1 text-ink text-sm shadow-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ink"
        >
          {t("trip.mapFit")}
        </button>
        <button
          type="button"
          onClick={() => setPaused((v) => !v)}
          className="rounded-md border border-line bg-card px-2.5 py-1 text-ink text-sm shadow-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ink"
        >
          {paused ? t("trip.mapPlay") : t("trip.mapPause")}
        </button>
      </div>
      {/* text alternative to the canvas; <ul> not <ol> so it stays out of the timeline lists */}
      <ul className="sr-only">
        {pts.map((p, i) => (
          <li key={p.id}>
            {i + 1}. {name(p.id)}
          </li>
        ))}
      </ul>
      {failed && (
        <p className="px-3 py-1 text-muted-foreground text-xs">{t("trip.mapUnavailable")}</p>
      )}
    </section>
  );
}
