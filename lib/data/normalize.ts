/** NFD (tách dấu) → bỏ dấu kết hợp → đ → d → lowercase → dấu câu thành khoảng trắng → gộp khoảng trắng. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[-–.,;:!?()'"/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
