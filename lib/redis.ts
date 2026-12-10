import { Redis } from "@upstash/redis";
import { env } from "./env";

let client: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (client === undefined)
    client =
      env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
        ? new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN })
        : null;
  return client;
}
