import createNextIntlPlugin from "next-intl/plugin";

export default createNextIntlPlugin("./i18n/request.ts")({
  // Route replay đọc data/replays/*.json bằng fs: phải đưa vào bundle Vercel.
  outputFileTracingIncludes: { "/api/replay/[id]": ["./data/replays/**"] },
});
