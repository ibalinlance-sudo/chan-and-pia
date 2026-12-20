import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { isAuthed } from "@/lib/auth";
import { scriptPost } from "@/lib/appsScript";
import { WISHES_TAG } from "@/lib/wishes";
import { GUESTS_TAG } from "@/lib/guests";

const unauthorized = () => NextResponse.json({ ok: false, error: "Please log in again." }, { status: 401 });
const bad = (error: string) => NextResponse.json({ ok: false, error }, { status: 400 });

export async function GET() {
  if (!(await isAuthed())) return unauthorized();
  const res = await scriptPost("rsvps");
  return NextResponse.json(res, { status: res.ok ? 200 : 502 });
}

/**
 * op "save" | "delete": add, edit or remove a reply in the "RSVP" tab ({ row?, was?, name, attending, guests, companions, message }).
 * op "saveGuest" | "deleteGuest": the "Guests" tab, the list the RSVP form searches ({ was?, name, seats }).
 */
export async function POST(req: Request) {
  if (!(await isAuthed())) return unauthorized();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return bad("Invalid request.");
  const s = (v: unknown, n = 1000) => String(v ?? "").slice(0, n);
  const row = Number.isInteger(b.row) && b.row >= 2 ? (b.row as number) : undefined;
  const was = b.was && typeof b.was === "object" ? { name: s(b.was.name, 120), submittedAt: s(b.was.submittedAt, 60) } : undefined;

  let action: string, payload: Record<string, unknown>;
  if (b.op === "saveGuest") {
    const name = s(b.name, 120).trim();
    if (!name) return bad("A name is required.");
    action = "saveGuest"; payload = { name, was: s(b.was, 120).trim() || undefined, seats: Math.max(1, Math.min(20, Math.floor(Number(b.seats)) || 1)) };
  } else if (b.op === "deleteGuest") {
    const name = s(b.name, 120).trim();
    if (!name) return bad("Which guest should be removed?");
    action = "deleteGuest"; payload = { name };
  } else if (b.op === "delete") {
    if (!row || !was) return bad("Which reply should be removed?");
    action = "deleteRsvp"; payload = { row, was };
  } else {
    const name = s(b.name, 120).trim();
    const attending = b.attending === "yes" || b.attending === "no" ? b.attending : "";
    if (!name || !attending) return bad("A name and a reply are required.");
    if (row && !was) return bad("Invalid request.");
    const guests = attending === "yes" ? Math.max(1, Math.min(20, Math.floor(Number(b.guests)) || 1)) : 0;
    action = "editRsvp"; payload = { row, was, name, attending, guests, companions: s(b.companions).trim(), message: s(b.message).trim() };
  }

  const res = await scriptPost(action, payload);
  if (!res.ok) {
    const old = /unknown action/i.test(String(res.error));
    return NextResponse.json({ ok: false, error: old ? "Your Google Apps Script is an older version. Paste the new google-apps-script/Code.gs and redeploy it (New version), then try again." : res.error || "Could not save." }, { status: 502 });
  }
  revalidateTag(WISHES_TAG); // the wishes wall and the RSVP form read the same rows
  revalidateTag(GUESTS_TAG); // the RSVP form's name search
  return NextResponse.json({ ok: true });
}
