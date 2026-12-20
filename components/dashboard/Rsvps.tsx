"use client";
import { useCallback, useEffect, useState } from "react";
import { Section } from "./fields";
import { slugify } from "@/lib/wedding";
import Seating from "./Seating";
import RsvpEditor, { type EditMode, type RsvpDraft } from "./RsvpEditor";

// invited: on the Guests tab (the list the RSVP form searches) but no reply yet; guests = seats allotted
type Row = { row?: number; submittedAt: string; name: string; attending: string; guests: number; companions?: string; message: string; guestLink: string; invited?: boolean };

const REFRESH_MS = 60_000;
const yesNo = (v: string) => { const t = String(v || "").trim().toLowerCase(); return /^(y|yes|attending|accept)/.test(t) ? "yes" : /^(n|no|not|decline)/.test(t) ? "no" : t; };
const time = (s: string) => { const t = Date.parse(s); return Number.isNaN(t) ? 0 : t; };

export default function Rsvps({ connected, hidden = [], onToggleHidden, tables = {}, onSetTable, couple = "" }: {
  connected: boolean; hidden?: string[]; onToggleHidden?: (id: string) => void;
  tables?: Record<string, string>; onSetTable?: (key: string, table: string) => void; couple?: string;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<"all" | "yes" | "waiting" | "no" | "unseated">("all");
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [editErr, setEditErr] = useState("");

  // straight from the "RSVP" tab of the Google Sheet, newest first
  const load = useCallback(async () => {
    if (!connected) return;
    setErr(""); setLoading(true);
    try {
      const res = await fetch("/api/admin/rsvps", { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Could not load RSVPs");
      const list = (data.rows as Row[]).map((x, i) => ({ ...x, attending: yesNo(x.attending), row: x.row ?? i + 2 }));
      list.sort((a, b) => time(b.submittedAt) - time(a.submittedAt) || (b.row ?? 0) - (a.row ?? 0));
      // guests on the list who haven't replied yet go after the replies
      const answered = new Set(list.map((r) => slugify(r.name)));
      const waiting: Row[] = (Array.isArray(data.guests) ? data.guests as { name: string; seats: number }[] : [])
        .filter((g) => g.name && !answered.has(slugify(g.name)))
        .map((g) => ({ name: g.name, guests: g.seats || 1, attending: "", submittedAt: "", message: "", guestLink: "", invited: true }));
      setRows([...list, ...waiting]);
      setUpdated(new Date());
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not load RSVPs"); }
    finally { setLoading(false); }
  }, [connected]);

  // keep in step with the sheet: on open, every minute, and when you come back to this tab
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [load]);

  const yes = rows?.filter((r) => r.attending === "yes") ?? [];
  const no = rows?.filter((r) => r.attending === "no") ?? [];
  const replies = rows?.filter((r) => !r.invited) ?? [];
  const waitingCount = (rows?.length ?? 0) - replies.length;
  const tableOf = (r: Row) => (tables[slugify(r.name)] ?? "").trim();
  const shown = (rows ?? []).filter((r) => filter === "all" || (filter === "waiting" ? r.invited : filter === "unseated" ? r.attending === "yes" && !tableOf(r) : r.attending === filter));
  const tableNames = [...new Set(Object.values(tables).map((t) => t.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  // add / edit / remove rows of the RSVP tab, then reload it from the sheet
  const send = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/admin/rsvps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ ok: false }));
    if (!data.ok) throw new Error(data.error || "Could not save");
  };
  const was = (r: Row) => ({ name: r.name, submittedAt: r.submittedAt });
  const modeOf = (e: Row | "new"): EditMode => e === "new" ? "new" : e.invited ? "guest" : "reply";
  const save = async (d: RsvpDraft) => {
    if (!editing) return;
    const old = editing !== "new" ? editing : null;
    setBusy(true); setEditErr("");
    try {
      if (modeOf(editing) === "reply") await send({ op: "save", ...d, row: old?.row, was: old && was(old) });
      else await send({ op: "saveGuest", name: d.name, seats: d.guests, was: old?.name });
      // a renamed guest keeps their reception table
      const oldTable = old ? tables[slugify(old.name)] : "";
      if (old && oldTable && slugify(old.name) !== slugify(d.name) && !tables[slugify(d.name)]) onSetTable?.(slugify(d.name), oldTable);
      setEditing(null);
      await load();
    } catch (e) { setEditErr(e instanceof Error ? e.message : "Could not save"); }
    finally { setBusy(false); }
  };
  const remove = async (r: Row) => {
    if (!window.confirm(r.invited
      ? `Remove ${r.name} from the guest list? They won't be able to find their name in the RSVP form.`
      : `Remove ${r.name || "this"} reply? This deletes the row from the RSVP tab. If they're on the guest list, they can RSVP again.`)) return;
    setBusy(true); setErr("");
    try {
      await send(r.invited ? { op: "deleteGuest", name: r.name } : { op: "delete", row: r.row, was: was(r) });
      if (editing && editing !== "new" && editing.name === r.name && editing.row === r.row) setEditing(null);
      await load();
    }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not remove"); }
    finally { setBusy(false); }
  };
  const draftOf = (r: Row | "new"): RsvpDraft => r === "new"
    ? { name: "", attending: "yes", guests: 1, companions: "", message: "" }
    : { name: r.name, attending: r.attending === "no" ? "no" : "yes", guests: r.guests || 1, companions: r.companions ?? "", message: r.message };
  const csvReply = (r: Row) => r.invited ? "no reply" : r.attending;

  const csv = () => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["Submitted", "Name", "Attending", "Guests", "Companions", "Table", "Message", "Personal link"].map(q).join(",")]
      .concat((rows ?? []).map((r) => [r.submittedAt, r.name, csvReply(r), r.guests, r.companions, tableOf(r), r.message, r.guestLink].map(q).join(",")));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "rsvps.csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Section id="responses" title="RSVP Responses" desc="Everything in the “RSVP” tab of your Google Sheet: replies from the RSVP form, people who said yes on their personal invite, and rows you add or edit in the sheet yourself. “+ Add guest” puts someone on the guest list with their pax; they then find their name in the RSVP form and add who's coming with them. Use Edit to change a guest or a reply, Remove to delete it. Messages appear on the site's wishes wall; hide any you don't want shown. Assign reception tables in the Table column, then Save. Guests find theirs at /table.">
      {!connected ? <p className="db-hint">Connect Google Apps Script to see responses.</p> : (
        <>
          <div className="db-stats">
            <div><b>{rows ? replies.length : "–"}</b><span>Replies{waitingCount ? ` · ${waitingCount} waiting` : ""}</span></div>
            <div><b>{rows ? yes.length : "–"}</b><span>Attending</span></div>
            <div><b>{rows ? yes.reduce((n, r) => n + (r.guests || 1), 0) : "–"}</b><span>Total guests</span></div>
            <div><b>{rows ? no.length : "–"}</b><span>Declined</span></div>
          </div>
          <div className="db-toolbar">
            <div className="db-seg">
              {(["all", "yes", "waiting", "unseated", "no"] as const).map((f) => (
                <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "yes" ? "Attending" : f === "waiting" ? "No reply" : f === "unseated" ? "No table" : "Declined"}</button>
              ))}
            </div>
            <span style={{ flex: 1 }} />
            {updated && <small className="db-hint db-updated">{loading ? "Updating…" : `Updated ${updated.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`}</small>}
            <button className="db-btn db-btn-ghost" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
            <button className="db-btn db-btn-ghost" onClick={csv} disabled={!rows?.length}>Download CSV</button>
            <button className="db-btn" onClick={() => { setEditErr(""); setEditing("new"); }} disabled={busy}>+ Add guest</button>
          </div>
          {editing && (
            <RsvpEditor key={editing === "new" ? "new" : `${editing.row ?? "g"}-${editing.name}-${editing.submittedAt}`} initial={draftOf(editing)} mode={modeOf(editing)}
              busy={busy} error={editErr} onSave={save} onCancel={() => setEditing(null)} />
          )}
          {err && <p className="db-err">{err}</p>}
          {rows && !rows.length && <p className="db-hint">No guests or replies yet. Use “+ Add guest” to start your guest list.</p>}
          {!!shown.length && (
            <div className="db-table-wrap">
              <table className="db-table">
                <thead><tr><th>Name</th><th>Reply</th><th>Pax</th><th>Table</th><th>Message</th><th>Received</th><th>Wishes wall</th><th><span className="db-sr">Actions</span></th></tr></thead>
                <tbody>
                  {shown.map((r, i) => (
                    <tr key={`${r.row ?? "g"}-${r.name}-${i}`}>
                      <td className="db-td-name">{r.name || <em>(no name)</em>}<small>{[r.attending === "yes" && r.companions && `with ${r.companions}`, r.guestLink && `personal invite · ${r.guestLink}`, r.invited ? "on the guest list · waiting for their RSVP" : r.row && `sheet row ${r.row}`].filter(Boolean).join(" · ")}</small></td>
                      <td className="db-td-reply"><span className={`db-pill db-pill-${r.attending === "yes" || r.attending === "no" ? r.attending : "pending"}`}>{r.attending === "yes" ? "Attending" : r.attending === "no" ? "Declined" : r.attending || "No reply"}</span></td>
                      <td className="db-td-guests" data-label="Pax">{r.attending === "yes" ? r.guests : r.invited ? <>{r.guests} <small className="db-inline-hint">allotted</small></> : "–"}</td>
                      <td className="db-td-table" data-label="Table">
                        {r.attending === "yes" && r.name ? (
                          <input className="db-table-input" list="db-table-names" value={tables[slugify(r.name)] ?? ""} placeholder="Assign…"
                            aria-label={`Table for ${r.name}`} onChange={(e) => onSetTable?.(slugify(r.name), e.target.value)} />
                        ) : "–"}
                      </td>
                      <td className="db-msg" data-label="Message">{r.message || "—"}</td>
                      <td className="db-td-date">{time(r.submittedAt) ? new Date(r.submittedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—"}</td>
                      <td className="db-td-wall">
                        {r.message?.trim() ? (
                          <button className={`db-btn ${hidden.includes(String(r.submittedAt)) ? "" : "db-btn-ghost"}`} onClick={() => onToggleHidden?.(String(r.submittedAt))}>
                            {hidden.includes(String(r.submittedAt)) ? "Hidden · Show" : "Shown · Hide"}
                          </button>
                        ) : <small>No message</small>}
                      </td>
                      <td className="db-td-actions">
                        <button className="db-btn db-btn-ghost" onClick={() => { setEditErr(""); setEditing(r); }} disabled={busy} aria-label={`Edit ${r.name || "reply"}`}>Edit</button>
                        <button className="db-btn db-btn-ghost db-danger" onClick={() => remove(r)} disabled={busy} aria-label={`Remove ${r.name || "reply"}`}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <datalist id="db-table-names">{tableNames.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          )}
          {rows && <Seating rows={rows} tables={tables} couple={couple} origin={typeof window !== "undefined" ? window.location.origin : ""} />}
        </>
      )}
    </Section>
  );
}
