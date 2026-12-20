import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { scriptPost } from "@/lib/appsScript";
import { WISHES_TAG, loadRows } from "@/lib/wishes";
import { findGuest, loadGuests, type GuestMatch } from "@/lib/guests";
import { slugify } from "@/lib/wedding";

// Public: GET /api/rsvp  →  { ok, listed, guests: [{ name, seats, responded }] }
// The RSVP form loads this once and suggests names instantly as the guest types.
// `listed: false` means there is no guest list in the sheet, so the form accepts any name.
export async function GET() {
  try {
    const list = await loadGuests();
    if (!list) return NextResponse.json({ ok: true, listed: false, guests: [] }, { headers: { "Cache-Control": "no-store" } });
    const rows = await loadRows().catch(() => []);
    const answered = new Set(rows.map((r) => slugify(r.name)));
    const guests: GuestMatch[] = list.map((g) => ({ ...g, responded: answered.has(slugify(g.name)) }));
    return NextResponse.json({ ok: true, listed: true, guests }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Guest list failed", e);
    return NextResponse.json({ ok: false, error: "We couldn’t load the guest list. Please try again." }, { status: 502 });
  }
}

// Public RSVP endpoint — forwards to the Apps Script so its URL stays private.
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ ok: false, error: "Invalid RSVP." }, { status: 400 });
  const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  let name = clip(b.name, 120).trim();
  const attending = b.attending === "yes" ? "yes" : b.attending === "no" ? "no" : "";
  if (!name || !attending) return NextResponse.json({ ok: false, error: "Name and attendance are required." }, { status: 400 });

  // With a guest list, only listed names may reply, and never with more people than their allotted seats.
  const list = await loadGuests().catch(() => null);
  let seats = 10;
  if (list) {
    const guest = findGuest(list, name);
    if (!guest) return NextResponse.json({ ok: false, error: "We couldn’t find your name on the guest list." }, { status: 400 });
    name = guest.name;
    seats = guest.seats;
  }
  const companions = attending === "yes" && Array.isArray(b.companions)
    ? b.companions.map((c: unknown) => clip(c, 120).trim()).filter(Boolean).slice(0, seats - 1)
    : [];
  const guests = attending === "yes" ? (list ? 1 + companions.length : Math.max(1, Math.min(seats, Number(b.guests) || 1))) : 0;

  const res = await scriptPost("rsvp", {
    name, attending, guests, companions,
    message: clip(b.message, 1000).trim(),
    guestLink: clip(b.guestLink, 80),
    submittedAt: new Date().toISOString(),
  });
  if (res.ok) revalidateTag(WISHES_TAG); // new message shows on the wishes wall right away
  return NextResponse.json({ ok: res.ok, guests, error: res.ok ? undefined : "Could not save your RSVP." }, { status: res.ok ? 200 : 502 });
}
