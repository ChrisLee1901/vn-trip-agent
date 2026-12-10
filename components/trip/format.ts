const f = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
export const vnd = (n: number) => f.format(n);
