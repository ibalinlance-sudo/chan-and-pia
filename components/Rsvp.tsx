"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useWedding } from "./WeddingProvider";
import { findInvite } from "@/lib/wedding";
import Photo from "./Photo";
import Monogram from "./Monogram";
import { IconArrow } from "./Icons";
import RsvpModal, { prefetchGuests } from "./RsvpModal";

/** Other sections can open the form with: window.dispatchEvent(new Event("open-rsvp")) */
export const openRsvp = () => window.dispatchEvent(new Event("open-rsvp"));

export default function Rsvp() {
  const wedding = useWedding();
  const { deadline, message, maxGuests } = wedding.rsvp;
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [daysLeft, setDaysLeft] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
    const idle = setTimeout(() => prefetchGuests().catch(() => {}), 1500); // list is ready before they tap Respond
    const end = Date.parse(`${deadline} 23:59:59`);
    if (!Number.isNaN(end)) setDaysLeft(Math.max(-1, Math.floor((end - Date.now()) / 86400000)));
    const onOpen = () => setOpen(true);
    window.addEventListener("open-rsvp", onOpen);
    return () => { clearTimeout(idle); window.removeEventListener("open-rsvp", onOpen); };
  }, [deadline]);

  return (
    <section id="rsvp" className="rsvp">
      <div className="bg-photo kenburns"><Photo name="rsvp" alt="" /></div>
      <div className="shade" />
      <div className="rsvp-panel reveal">
        <Monogram />
        <p className="rsvp-script">Will you join us?</p>
        <h2 className="rsvp-title">RSVP</h2>
        <div className="rsvp-deadline">
          <span>Kindly reply by</span>
          <strong>{deadline}</strong>
          {daysLeft !== null && daysLeft >= 0 && <small>{daysLeft === 0 ? "Today is the last day" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left to respond`}</small>}
        </div>
        <p className="rsvp-text">{message}</p>
        <button className="rsvp-btn" onClick={() => setOpen(true)}>
          <span>Respond Now</span> <IconArrow />
        </button>
      </div>

      {mounted && open && createPortal(
        <RsvpModal deadline={deadline} maxGuests={maxGuests} onClose={() => setOpen(false)}
          defaultName={findInvite(wedding, new URLSearchParams(window.location.search).get("to"))?.name ?? ""} />,
        document.body
      )}
    </section>
  );
}
