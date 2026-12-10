import { join } from "node:path";
import { startFakeLlm } from "./fake-llm";

export default async function globalSetup() {
  return await startFakeLlm(8089, join(import.meta.dirname, "fixtures", "llm"));
}
