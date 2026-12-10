import { z } from "zod";

export const TOPICS = ["food", "events", "tips", "transport"] as const;
export type Topic = (typeof TOPICS)[number];

// Lý do giữ từng domain: docs/adr/0002-web-digest.md.
export const WEB_ALLOWED_DOMAINS = [
  "vietnam.travel",
  "en.wikivoyage.org",
  "vi.wikivoyage.org",
  "vnexpress.net",
  "tuoitre.vn",
  "lonelyplanet.com",
];

export const WebSourceSchema = z.object({
  id: z.string().regex(/^S\d+$/),
  url: z.string().url(),
  domain: z.string(),
  title: z.string(),
  fetchedAt: z.string(),
});
export const WebNoteSchema = z.object({
  claim: z.string().max(200),
  quote: z.string().max(300),
  sourceId: z.string().regex(/^S\d+$/),
});
export const WebDigestSchema = z.object({
  destId: z.string(),
  topic: z.enum(TOPICS),
  builtAt: z.string(),
  model: z.string(),
  sources: z.array(WebSourceSchema).max(10),
  notes: z.array(WebNoteSchema).max(12),
});

export type WebSource = z.infer<typeof WebSourceSchema>;
export type WebNote = z.infer<typeof WebNoteSchema>;
export type WebDigest = z.infer<typeof WebDigestSchema>;
