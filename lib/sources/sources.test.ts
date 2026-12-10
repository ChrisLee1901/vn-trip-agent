import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getRate } from "./fx";
import { safeFetch } from "./http";
import { fetchForecast, getWeather } from "./open-meteo";

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
const forecastBody = {
  daily: {
    time: ["2027-01-01", "2027-01-02"],
    precipitation_probability_max: [10, 80],
    temperature_2m_min: [14.5, 15],
    temperature_2m_max: [24, 25.5],
  },
};

describe("fetchForecast", () => {
  it("maps the 3 daily fields and calls Open-Meteo with the right params", async () => {
    const f = vi.fn(() => json(forecastBody));
    const r = await fetchForecast(11.9, 108.4, "2027-01-01", 2, f);
    expect(r).toEqual([
      { date: "2027-01-01", rainProb: 10, tMin: 14.5, tMax: 24, source: "forecast" },
      { date: "2027-01-02", rainProb: 80, tMin: 15, tMax: 25.5, source: "forecast" },
    ]);
    const url = String((f.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("api.open-meteo.com/v1/forecast");
    expect(url).toContain(
      "daily=precipitation_probability_max,temperature_2m_min,temperature_2m_max",
    );
    expect(url).toContain("timezone=Asia%2FHo_Chi_Minh");
  });
});

describe("getWeather", () => {
  const today = "2026-12-10";
  it("uses forecast inside the 16-day window", async () => {
    const f = vi.fn(() => json(forecastBody));
    const r = await getWeather("da-lat", "2026-12-20", 2, today, f);
    expect(r.map((d) => d.source)).toEqual(["forecast", "forecast"]);
  });
  it("uses climate without calling f when start is 20 days out", async () => {
    const f = vi.fn();
    const r = await getWeather("da-lat", "2026-12-30", 2, today, f);
    expect(f).not.toHaveBeenCalled();
    expect(r).toHaveLength(2);
    expect(r.every((d) => d.source === "climate")).toBe(true);
  });
  it("falls back to climate when f fails or returns junk", async () => {
    const boom = vi.fn(() => Promise.reject(new Error("timeout")));
    expect((await getWeather("da-lat", "2026-12-12", 2, today, boom))[0].source).toBe("climate");
    const junk = vi.fn(() => json({ daily: {} }));
    expect((await getWeather("da-lat", "2026-12-12", 2, today, junk))[0].source).toBe("climate");
  });
  it("returns [] for an unknown destination, never throws", async () => {
    expect(await getWeather("paris", "2027-03-10", 2, today)).toEqual([]);
  });
});

describe("getRate", () => {
  it("reads the live rate", async () => {
    const f = vi.fn(() =>
      json({
        result: "success",
        time_last_update_unix: 1_796_000_000,
        rates: { VND: 25000, USD: 1 },
      }),
    );
    const r = await getRate("USD", "VND", f);
    expect(r).toMatchObject({ rate: 25000, source: "live" });
  });
  it("falls back to the snapshot when f fails", async () => {
    const r = await getRate("USD", "VND", () => Promise.reject(new Error("down")));
    expect(r.source).toBe("fallback");
    expect(r.rate).toBeGreaterThan(20000);
    expect(r.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("safeFetch", () => {
  it("rejects hosts outside the allowlist", async () => {
    await expect(safeFetch("https://evil.example/")).rejects.toThrow();
    await expect(safeFetch("http://api.open-meteo.com/v1/forecast")).rejects.toThrow();
  });
});

describe("runtime fetch guard", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) return n === "llm" && dir === "lib" ? [] : walk(p);
      return /\.(ts|tsx)$/.test(n) && !n.endsWith(".test.ts") ? [p] : [];
    });
  const files = ["lib", "app"].flatMap((d) => {
    try {
      return walk(d);
    } catch {
      return [];
    }
  });
  it("only lib/sources/http.ts calls fetch(", () => {
    const bad = files.filter(
      (p) =>
        p.replaceAll("\\", "/") !== "lib/sources/http.ts" &&
        /\bfetch\(/.test(readFileSync(p, "utf8")),
    );
    expect(bad).toEqual([]);
  });
  it("no offline-only sources referenced at runtime", () => {
    const bad = files.filter((p) =>
      /nominatim|overpass|router\.project-osrm/i.test(readFileSync(p, "utf8")),
    );
    expect(bad).toEqual([]);
  });
});
