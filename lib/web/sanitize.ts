const INSTRUCTION = /ignore (all|previous)|system prompt|you are now|<\/?(system|tool|untrusted)/i;

/** Bỏ dòng giống chỉ thị, HTML, markdown, URL, email; NFC; gộp khoảng trắng. */
export function sanitize(s: string): string {
  return s
    .split(/\r?\n/)
    .filter((l) => !INSTRUCTION.test(l))
    .join(" ")
    .replace(/<[^>]*>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+|www\.\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    .replace(/[*_`#>~|]+/g, " ")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}
