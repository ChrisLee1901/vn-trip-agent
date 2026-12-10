/** Replay phải tất định và offline: chặn fetch để thời tiết rơi về climate, tỉ giá về data/fx-fallback.json. Chỉ eval gọi, không đụng runtime. */
export function blockNetwork() {
  globalThis.fetch = () => Promise.reject(new Error("offline replay"));
}
