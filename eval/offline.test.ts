import { afterEach, describe, expect, it, vi } from "vitest";
import { getRate } from "../lib/sources/fx";
import { getWeather } from "../lib/sources/open-meteo";
import { blockNetwork } from "./offline";

afterEach(() => vi.unstubAllGlobals());

describe("blockNetwork (replay determinism)", () => {
  it("weather falls to climate and fx to fallback without any real fetch", async () => {
    const real = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", real);
    blockNetwork();
    const w = await getWeather("da-lat", "2026-12-11", 2, "2026-12-10");
    expect(w.map((d) => d.source)).toEqual(["climate", "climate"]);
    expect((await getRate("USD", "VND")).source).toBe("fallback");
    expect(real).not.toHaveBeenCalled();
  });
});
