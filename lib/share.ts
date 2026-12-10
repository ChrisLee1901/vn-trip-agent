import { nanoid } from "nanoid";
import { getRedis } from "./redis";
import { Itinerary } from "./trip/schema";

type R = NonNullable<ReturnType<typeof getRedis>>;

export const ID_RE = /^[A-Za-z0-9_-]{10}$/;

export async function saveTrip(it: Itinerary, redis: R | null = getRedis()): Promise<string> {
  if (!redis) throw new Error("share_unavailable");
  const id = nanoid(10);
  await redis.set(`trip:${id}`, it); // no TTL: shared links are meant to last
  return id;
}

export async function loadTrip(
  id: string,
  redis: R | null = getRedis(),
): Promise<Itinerary | null> {
  if (!ID_RE.test(id) || !redis) return null;
  const parsed = Itinerary.safeParse(await redis.get(`trip:${id}`));
  return parsed.success ? parsed.data : null;
}
