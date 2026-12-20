"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Monogram from "./Monogram";
import { highlight, normName, suggest } from "@/lib/nameMatch";

type Status = "idle" | "sending" | "done" | "error";
type Match = { name: string; seats: number; responded?: boolean };
type GuestList = { listed: boolean; guests: Match[] };

// The guest list is fetched once (as early as the RSVP section appears) and searched in the browser.
let listPromise: Promise<GuestList> | null = null;
export function prefetchGuests(): Promise<GuestList> {
  listPromise ??= fetch("/api/rsvp")
    .then((r) => r.json())
    .then((d) => {
      if (!d.ok) throw new Error(d.error || "Guest list failed");
      return { listed: d.listed !== false, guests: (d.guests ?? []) as Match[] };
    })
    .catch((e) => { listPromise = null; throw e; }); // let the next try fetch again
  return listPromise;
}
const MAX_MSG = 500;

type Props = { deadline: string; maxGuests: number; defaultName: string; onClose: () => void };

/** Step 1: find your name on the guest list. Step 2: seats allotted, who is coming, a message. */
export default function RsvpModal({ deadline, maxGuests, defaultName, onClose }: Props) {
  const [guest, setGuest] = useState<Match | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [attending, setAttending] = useState<"yes" | "no" | "">("");
  const [companions, setCompanions] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [nudged, setNudged] = useState(false);
  const [err, setErr] = useState("");
  const msgRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    document.body.classList.add("locked");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { document.body.classList.remove("locked"); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const pick = (m: Match) => {
    setGuest(m);
    setCompanions(Array.from({ length: Math.max(0, m.seats - 1) }, () => ""));
    setAttending(""); setErr(""); setNudged(false);
  };

  const named = companions.map((c) => c.trim()).filter(Boolean);
  const blanks = companions.length - named.length;
  const seatsLabel = (n: number) => `${n} seat${n === 1 ? "" : "s"}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!guest) return;
    if (!attending) return setErr("Please let us know if you can attend.");
    if (!msg.trim() && !nudged) {
      setErr(""); setNudged(true);
      setTimeout(() => msgRef.current?.focus(), 50);
      return;
    }
    setErr("");
    setStatus("sending");
    try {
      const res = await fetch("/api/rsvp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: guest.name, attending, message: msg.trim(),
          companions: attending === "yes" ? named : [],
          guests: attending === "yes" ? 1 + named.length : 0,
          guestLink: new URLSearchParams(window.location.search).get("to") ?? "",
        }),
      });
      const data = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !data.ok) throw new Error(data.error || `RSVP failed (${res.status})`);
      setStatus("done");
      if (msg.trim()) window.dispatchEvent(new Event("wishes-refresh"));
    } catch (ex) {
      console.error(ex);
      setErr(ex instanceof Error && ex.message && !ex.message.startsWith("RSVP failed") ? ex.message : "");
      setStatus("error");
    }
  }

  const seeWishes = () => { onClose(); setTimeout(() => document.getElementById("wishes")?.scrollIntoView({ behavior: "smooth" }), 50); };
  const first = guest?.name.split(/\s+/)[0] ?? "";

  return (
    <div className="rm" role="dialog" aria-modal="true" aria-labelledby="rm-title" onClick={onClose}>
      <div className="rm-card" onClick={(e) => e.stopPropagation()}>
        <span className="rm-frame" aria-hidden />
        <button className="rm-close" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>

        {status === "done" && guest ? (
          <div className="rm-done">
            <div className="rm-seal"><Monogram /></div>
            <h3 className="rm-title">Thank you, {first}!</h3>
            <p className="rm-lead">
              {attending === "yes"
                ? `We’ve saved ${seatsLabel(1 + named.length)} for you${named.length ? ` and ${named.join(", ")}` : ""}. We can’t wait to celebrate with you.`
                : "You’ll be missed. Thank you for letting us know."}
            </p>
            {attending === "yes" && blanks > 0 && <p className="rm-hint rm-done-note">{seatsLabel(blanks)} without a name {blanks === 1 ? "was" : "were"} marked as declined.</p>}
            {msg.trim() && <button className="rm-link" onClick={seeWishes}>See your message on our wall →</button>}
            <button className="rm-submit" onClick={onClose}>Close</button>
          </div>
        ) : !guest ? (
          <FindName deadline={deadline} maxGuests={maxGuests} defaultName={defaultName} onPick={pick} />
        ) : (
          <form onSubmit={submit} noValidate>
            <header className="rm-head">
              <Monogram />
              <h3 id="rm-title" className="rm-title">Will you join us, {first}?</h3>
              <p className="rm-eyebrow">Kindly reply by {deadline}</p>
            </header>

            <div className="rm-body">
              <div className="rm-seats">
                <span>Number of Seats Allotted</span>
                <strong>{guest.seats}</strong>
                <button type="button" className="rm-back" onClick={() => setGuest(null)}>Not {guest.name}? Search again</button>
              </div>

              {guest.responded && <p className="rm-hint rm-center">We already have a reply from you. Sending this again will update it.</p>}

              <fieldset className="rm-field">
                <legend className="rm-label">Will you attend?</legend>
                <div className="rm-choices">
                  {([["yes", "Joyfully accept"], ["no", "Regretfully decline"]] as const).map(([v, t]) => (
                    <button key={v} type="button" className={`rm-choice ${attending === v ? "on" : ""}`} aria-pressed={attending === v} onClick={() => setAttending(v)}>
                      <span className="rm-radio" aria-hidden />
                      <span>{t}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              {attending === "yes" && guest.seats > 1 && (
                <div className="rm-field">
                  <span className="rm-label">Who will be with you? <em>(full names)</em></span>
                  <div className="rm-party">
                    <input value={guest.name} disabled aria-label="You" />
                    {companions.map((c, i) => (
                      <input key={i} value={c} maxLength={120} autoComplete="off" placeholder={`Guest ${i + 2} — full name`} aria-label={`Guest ${i + 2} name`}
                        onChange={(e) => setCompanions((list) => list.map((x, j) => (j === i ? e.target.value : x)))} />
                    ))}
                  </div>
                  {blanks > 0 && (
                    <p className="rm-warn" role="status">
                      <b>Note:</b> {blanks === companions.length ? "Your reserved seat" + (blanks > 1 ? "s" : "") : seatsLabel(blanks)} without a name will be
                      considered <b>declined</b>. Please enter the name of everyone joining you.
                    </p>
                  )}
                </div>
              )}

              <label className={`rm-field ${nudged && !msg.trim() ? "rm-nudge" : ""}`}>
                <span className="rm-label">Leave a message for the couple</span>
                <textarea ref={msgRef} value={msg} onChange={(e) => setMsg(e.target.value.slice(0, MAX_MSG))} rows={3}
                  placeholder={attending === "no" ? "Even if you can’t make it, a few kind words would mean so much…" : "Share a blessing, a memory or a few kind words…"} />
                {nudged && !msg.trim()
                  ? <small className="rm-hint rm-nudge-text">A few words from you would mean the world to us. Write a short message, or send your reply without one.</small>
                  : <small className="rm-hint rm-count"><span>Shared on our wishes wall</span><span>{msg.length}/{MAX_MSG}</span></small>}
              </label>

              {err && <p className="rm-err" role="alert">{err}</p>}
              {status === "error" && !err && <p className="rm-err" role="alert">Sorry, we couldn&apos;t send your reply. Please try again or message the couple directly.</p>}
            </div>

            <footer className="rm-foot">
              <button className="rm-submit" disabled={status === "sending"}>
                {status === "sending" ? "Sending…" : nudged && !msg.trim() ? "Send without a message" : "Send Response"}
              </button>
            </footer>
          </form>
        )}
      </div>
    </div>
  );
}

function FindName({ deadline, maxGuests, defaultName, onPick }: { deadline: string; maxGuests: number; defaultName: string; onPick: (m: Match) => void }) {
  const [q, setQ] = useState(defaultName);
  const [list, setList] = useState<GuestList | null>(null);
  const [failed, setFailed] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const load = () => { setFailed(false); prefetchGuests().then(setList, () => setFailed(true)); };
  useEffect(() => { load(); setTimeout(() => input.current?.focus({ preventScroll: true }), 350); }, []);

  const term = normName(q);
  const matches = useMemo(() => (list?.listed && term ? suggest(list.guests, q) : []), [list, q, term]);
  useEffect(() => setHi(0), [q]);

  const choose = (m: Match | undefined) => m && onPick(m);
  const onKey = (e: React.KeyboardEvent) => {
    if (!matches.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % matches.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + matches.length) % matches.length); }
    else if (e.key === "Enter") { e.preventDefault(); choose(matches[hi]); }
  };

  return (
    <div className="rm-find">
      <header className="rm-head">
        <Monogram />
        <h3 id="rm-title" className="rm-title">The favor of your reply is requested</h3>
        <p className="rm-eyebrow">Kindly reply by {deadline}</p>
      </header>
      <div className="rm-body">
        <label className="rm-field" htmlFor="rm-search">
          <span className="rm-label rm-label-lg">Guest Search</span>
        </label>
        <div className="rm-combo">
          <input id="rm-search" ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder="Start typing your name…" maxLength={80} autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
            role="combobox" aria-autocomplete="list" aria-expanded={matches.length > 0} aria-controls="rm-suggest"
            aria-activedescendant={matches.length ? `rm-opt-${hi}` : undefined} />
          {q && <button type="button" className="rm-clear" onClick={() => { setQ(""); input.current?.focus(); }} aria-label="Clear">×</button>}
        </div>

        <div className="rm-results" aria-live="polite">
          {matches.length > 0 && (
            <ul id="rm-suggest" role="listbox" className="rm-suggest" aria-label="Matching guests">
              {matches.map((m, i) => (
                <li key={m.name} id={`rm-opt-${i}`} role="option" aria-selected={i === hi}
                  className={i === hi ? "on" : ""} onMouseEnter={() => setHi(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(m)}>
                  <svg viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
                  <span className="rm-opt-name">
                    {highlight(m.name, q).map((p, k) => (p.on ? <b key={k}>{p.text}</b> : <span key={k}>{p.text}</span>))}
                    {m.responded && <small>Already replied</small>}
                  </span>
                  <em>{m.seats} seat{m.seats === 1 ? "" : "s"}</em>
                </li>
              ))}
            </ul>
          )}
          {term && !list && !failed && <p className="rm-status">Loading guest list…</p>}
          {failed && <p className="rm-err">We couldn’t load the guest list. <button type="button" className="rm-back" onClick={load}>Try again</button></p>}
          {list?.listed && term.length >= 2 && !matches.length && (
            <p className="rm-status rm-status-soft">We can’t find “{q.trim()}” on our guest list. Try your name as written on your invitation, or message the couple.</p>
          )}
          {list && !list.listed && term && (
            <button type="button" className="rm-match" onClick={() => onPick({ name: q.trim().replace(/\s+/g, " "), seats: Math.max(1, maxGuests) })}>
              <span>Continue as {q.trim()}</span><em>→</em>
            </button>
          )}
        </div>
        <p className="rm-policy">
          <b>Note:</b> Only guests who have confirmed their RSVP will attend.<br />
          <strong>Strictly no plus one.</strong><br />
          <i>Please refer to the number of guests allotted for you. Thank you for understanding.</i>
        </p>
      </div>
    </div>
  );
}
