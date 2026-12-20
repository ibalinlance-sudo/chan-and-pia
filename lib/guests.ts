import { unstable_cache } from "next/cache";
import { appsScriptConfigured, scriptGet } from "./appsScript";
import { slugify } from "./wedding";

export const GUESTS_TAG = "guests";
export type Guest = { name: string; seats: number };
export type GuestMatch = Guest & { responded: boolean };

/** The "Guests" tab of the sheet, or null when it doesn't exist (the RSVP form then takes any name). */
export const loadGuests = unstable_cache(
  async (): Promise<Guest[] | null> => {
    if (!appsScriptConfigured()) return null;
    const res = await scriptGet("guests", { cache: "no-store" });
    if (!res.ok || !Array.isArray(res.guests)) return null; // older Code.gs without the guest list
    return (res.guests as Guest[])
      .map((g) => ({ name: String(g.name ?? "").trim(), seats: Math.max(1, Math.min(20, Math.floor(Number(g.seats)) || 1)) }))
      .filter((g) => g.name);
  },
  ["rsvp-guests"],
  { revalidate: 60, tags: [GUESTS_TAG] }
);

export const findGuest = (list: Guest[], name: string) => list.find((g) => slugify(g.name) === slugify(name));
