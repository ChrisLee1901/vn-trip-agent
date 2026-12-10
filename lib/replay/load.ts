import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Recording, RecordingSchema } from "./types";

const DIR = join(process.cwd(), "data", "replays");

export async function listRecordings(): Promise<Recording[]> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith(".json"));
  return Promise.all(
    files.map(async (f) => RecordingSchema.parse(JSON.parse(await readFile(join(DIR, f), "utf8")))),
  );
}
