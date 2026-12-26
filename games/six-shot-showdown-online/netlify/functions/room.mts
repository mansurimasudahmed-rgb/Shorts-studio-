// Room codes for "Play with a friend".
//
// The two players' devices talk to each other directly (WebRTC). This function only introduces them:
// the room's owner waits here, the friend leaves a connection offer, the owner leaves an answer.
// Nothing about a match ever passes through it, and no names or accounts are stored.
//
// Every request is a POST with a JSON body: { op, code, ... }
//   new                      -> { code, key }                 owner opens a room
//   poll   code key          -> { offer: { id, sdp } | null } owner looks for a friend
//   answer code key id sdp   -> { ok }                        owner replies to that friend
//   busy   code key gid      -> { ok }                        owner says who is in the room ('' = free again)
//   close  code key          -> { ok }
//   join   code gid id sdp   -> { ok }                        friend knocks
//   wait   code gid id       -> { sdp | null }                friend looks for the reply
// Problems come back as { err: 'gone' | 'full' | 'bad' }.
import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

const LETTERS = "BCDFGHJKMNPQRSTVWXYZ23456789"; // no vowels (no accidental words) and nothing that looks alike
const CODE_LEN = 5;
const ROOM_LIFE = 2 * 60 * 60 * 1000;
const MAX_SDP = 8000;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const bad = (status = 400) => json({ err: "bad" }, status);

const isId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{8,40}$/.test(v);
const isSdp = (v: unknown): v is string => typeof v === "string" && v.startsWith("v=0") && v.length <= MAX_SDP;
const isCode = (v: unknown): v is string =>
  typeof v === "string" && v.length === CODE_LEN && [...v].every((c) => LETTERS.includes(c));

const random = (n: number, letters: string) => {
  let out = "";
  while (out.length < n) {
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) {
      // skip the uneven tail of the byte range so every letter is equally likely
      if (b < 256 - (256 % letters.length) && out.length < n) out += letters[b % letters.length];
    }
  }
  return out;
};
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

type Room = { key: string; t: number };

export default async (req: Request, context: Context) => {
  if (Number(req.headers.get("content-length") || 0) > MAX_SDP * 2) return bad(413);
  let q: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > MAX_SDP * 2) return bad(413);
    q = JSON.parse(raw);
  } catch {
    return bad();
  }
  if (!q || typeof q !== "object") return bad();

  const store = getStore({ name: "rooms", consistency: "strong" });
  const now = Date.now();

  if (q.op === "new") {
    const key = random(24, "abcdefghijkmnpqrstuvwxyz23456789");
    for (let i = 0; i < 5; i++) {
      const code = random(CODE_LEN, LETTERS);
      const { modified } = await store.setJSON(`${day(now)}/${code}/room`, { key, t: now }, { onlyIfNew: true });
      if (modified) {
        context.waitUntil(sweep(store, now));
        return json({ code, key });
      }
    }
    return json({ err: "bad" }, 503);
  }

  if (!isCode(q.code)) return json({ err: "gone" });
  // rooms are filed by day; just after midnight a room can still be under yesterday
  let base = "";
  let room: Room | null = null;
  for (const d of [day(now), day(now - ROOM_LIFE)]) {
    base = `${d}/${q.code}/`;
    room = (await store.get(base + "room", { type: "json" })) as Room | null;
    if (room) break;
  }
  if (!room || now - room.t > ROOM_LIFE) return json({ err: "gone" });

  switch (q.op) {
    // ---- the owner
    case "poll":
    case "answer":
    case "busy":
    case "close": {
      if (q.key !== room.key) return bad(403);
      if (q.op === "poll") return json({ offer: await store.get(base + "offer", { type: "json" }) });
      if (q.op === "answer") {
        if (!isId(q.id) || !isSdp(q.sdp)) return bad();
        await store.setJSON(base + "answer", { id: q.id, sdp: q.sdp });
        return json({ ok: 1 });
      }
      if (q.op === "busy") {
        if (q.gid !== "" && !isId(q.gid)) return bad();
        await store.setJSON(base + "busy", { gid: q.gid });
        return json({ ok: 1 });
      }
      await Promise.all(["room", "offer", "answer", "busy"].map((k) => store.delete(base + k)));
      return json({ ok: 1 });
    }
    // ---- the friend
    case "join":
    case "wait": {
      if (!isId(q.gid) || !isId(q.id)) return bad();
      const busy = (await store.get(base + "busy", { type: "json" })) as { gid: string } | null;
      if (busy && busy.gid && busy.gid !== q.gid) return json({ err: "full" });
      if (q.op === "join") {
        if (!isSdp(q.sdp)) return bad();
        await store.setJSON(base + "offer", { id: q.id, gid: q.gid, sdp: q.sdp });
        return json({ ok: 1 });
      }
      const a = (await store.get(base + "answer", { type: "json" })) as { id: string; sdp: string } | null;
      return json({ sdp: a && a.id === q.id ? a.sdp : null });
    }
  }
  return bad();
};

// Rooms from earlier days are finished: remove them.
async function sweep(store: ReturnType<typeof getStore>, now: number) {
  const keep = new Set([day(now), day(now - ROOM_LIFE)]);
  const { directories } = await store.list({ directories: true });
  for (const d of directories) {
    if (keep.has(d.replace(/\/$/, ""))) continue;
    const { blobs } = await store.list({ prefix: d.endsWith("/") ? d : d + "/" });
    await Promise.all(blobs.map((b) => store.delete(b.key)));
  }
}

export const config: Config = {
  path: "/api/room",
  method: "POST",
  rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
