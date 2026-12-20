"use client";
import { useEffect, useRef, useState } from "react";

export type RsvpDraft = { name: string; attending: "yes" | "no"; guests: number; companions: string; message: string };

/**
 * "new" / "guest": a guest-list entry (name + pax allotted); the guest adds companions and a message when they RSVP.
 * "reply": a reply already in the RSVP tab, every field editable.
 */
export type EditMode = "new" | "guest" | "reply";

export default function RsvpEditor({ initial, mode, busy, error, onSave, onCancel }: {
  initial: RsvpDraft; mode: EditMode; busy: boolean; error: string;
  onSave: (d: RsvpDraft) => void; onCancel: () => void;
}) {
  const [d, setD] = useState<RsvpDraft>(initial);
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (p: Partial<RsvpDraft>) => setD((x) => ({ ...x, ...p }));
  const pax = Math.max(1, Math.min(20, Math.floor(d.guests) || 1));
  const reply = mode === "reply";
  const title = mode === "new" ? "Add guest" : reply ? `Edit reply · ${initial.name || "no name"}` : `Edit guest · ${initial.name}`;

  useEffect(() => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    nameRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <form ref={formRef} className="db-card db-rsvp-edit" onSubmit={(e) => { e.preventDefault(); if (d.name.trim()) onSave({ ...d, name: d.name.trim(), guests: !reply || d.attending === "yes" ? pax : 0 }); }}>
      <div className="db-card-head"><h3>{title}</h3></div>
      {!reply && <p className="db-hint db-rsvp-edit-note">They&apos;ll find their name in the RSVP form on the site and fill in who&apos;s coming with them and their message there.</p>}
      <div className="db-grid db-grid-2">
        <label className="db-field">
          <span className="db-label">Name</span>
          <input ref={nameRef} value={d.name} maxLength={120} required placeholder="Full name" onChange={(e) => set({ name: e.target.value })} />
        </label>
        {reply && <div className="db-field">
          <span className="db-label">Reply</span>
          <div className="db-seg" role="radiogroup" aria-label="Reply">
            <button type="button" role="radio" aria-checked={d.attending === "yes"} className={d.attending === "yes" ? "on" : ""} onClick={() => set({ attending: "yes" })}>Attending</button>
            <button type="button" role="radio" aria-checked={d.attending === "no"} className={d.attending === "no" ? "on" : ""} onClick={() => set({ attending: "no" })}>Declined</button>
          </div>
        </div>}
        {(!reply || d.attending === "yes") && (
            <div className="db-field">
              <span className="db-label">Pax <em>({reply ? "including the guest" : "seats allotted, including the guest"})</em></span>
              <div className="db-pax">
                <button type="button" aria-label="One less" disabled={pax <= 1} onClick={() => set({ guests: pax - 1 })}>−</button>
                <input type="number" inputMode="numeric" min={1} max={20} value={pax} aria-label="Pax"
                  onChange={(e) => set({ guests: Number(e.target.value) })} />
                <button type="button" aria-label="One more" disabled={pax >= 20} onClick={() => set({ guests: pax + 1 })}>+</button>
              </div>
            </div>
        )}
        {reply && d.attending === "yes" && (
          <label className="db-field">
            <span className="db-label">Coming with <em>(optional)</em></span>
            <input value={d.companions} maxLength={1000} placeholder="e.g. Maria Santos, Jose Santos" onChange={(e) => set({ companions: e.target.value })} />
          </label>
        )}
        {reply && (
          <label className="db-field db-wide">
            <span className="db-label">Message <em>(optional, shows on the wishes wall)</em></span>
            <textarea rows={2} value={d.message} maxLength={1000} onChange={(e) => set({ message: e.target.value })} />
          </label>
        )}
      </div>
      {error && <p className="db-err">{error}</p>}
      <div className="db-rsvp-edit-actions">
        <button type="button" className="db-btn db-btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="db-btn" disabled={busy || !d.name.trim()}>{busy ? "Saving…" : mode === "new" ? "Add guest" : "Save changes"}</button>
      </div>
    </form>
  );
}
