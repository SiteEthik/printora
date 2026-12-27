import { createHash } from "node:crypto";
import { createAdminClient } from "./supabase/admin";
type Entry = { count: number; resetAt: number };
const memory = new Map<string, Entry>();
export function rateLimit(key: string, limit = 10, windowMs = 60000) {
  const now = Date.now();
  const current = memory.get(key);
  if (!current || current.resetAt <= now) {
    if (memory.size >= 10000) memory.delete(memory.keys().next().value!);
    memory.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1 };
  }
  current.count++;
  return {
    ok: current.count <= limit,
    remaining: Math.max(0, limit - current.count),
  };
}
export async function checkTraffic(key: string, limit: number) {
  const token_key = createHash("sha256").update(key).digest("hex");
  if (!rateLimit(token_key, limit).ok) return { ok: false };
  try {
    const { data, error } = await createAdminClient().rpc("consume_request", {
      token_key,
      ceiling: limit,
    });
    if (error || data === null) return { ok: false, offline: true };
    return { ok: data === true };
  } catch {
    return { ok: false, offline: true };
  }
}
