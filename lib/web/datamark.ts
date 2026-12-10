/** Spotlighting: khoảng trắng thành `mark` để reader phân biệt dữ liệu với chỉ thị. */
export const datamark = (s: string, mark = "^"): string => s.replace(/\s+/g, mark);
