import createNextIntlPlugin from "next-intl/plugin";

export default createNextIntlPlugin("./i18n/request.ts")({
  // Route replay đọc data/replays/*.json bằng fs: phải đưa vào bundle Vercel.
  outputFileTracingIncludes: {
    "/api/replay/[id]": ["./data/replays/**"],
    // Ảnh OG đọc font đóng gói bằng fs.
    "/[locale]/trip/[id]/opengraph-image": ["./assets/fonts/**"],
    // web_digest đọc data/web-digests/*.json khi Upstash trống hoặc hết hạn.
    "/api/chat": ["./data/web-digests/**"],
  },
});
