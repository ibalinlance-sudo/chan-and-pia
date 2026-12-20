"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useWedding } from "./WeddingProvider";
import Monogram from "./Monogram";
import { IconCopy } from "./Icons";
import { useToast, copyText } from "./useToast";

type Account = { bank: string; accountName: string; accountNumber: string; qr: string };

/** "E-Wallet - GCash" → { kind: "E-Wallet", name: "GCash" }; a plain "GCash" has no kind. */
const split = (bank: string) => {
  const m = bank.match(/^\s*(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { kind: m[1], name: m[2] } : { kind: "", name: bank.trim() };
};
const fileName = (bank: string, src: string) => `${bank.replace(/\W+/g, "-").replace(/^-|-$/g, "")}-QR${(src.match(/\.(png|jpe?g|webp)(?:$|\?)/i)?.[0] ?? ".png").replace(/\?$/, "")}`;

export default function Gifts() {
  const wedding = useWedding();
  const { intro, accounts } = wedding.gifts as { intro: string; accounts: Account[] };
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<Account | null>(null);
  const toast = useToast();
  if (!accounts.length) return null;

  const copy = async (a: Account) => (await copyText(a.accountNumber.replace(/\s/g, ""))) && toast.show(`${split(a.bank).name} number copied`);

  return (
    <section id="gifts" className="section sec-cream grain center gifts">
      <div className="container">
        <header className="reveal">
          <p className="gifts-script">With Gratitude</p>
          <h2 className="title">Gift Suggestion</h2>
          <div className="rule" />
        </header>
        <p className="gifts-intro reveal d1">{intro}</p>

        {accounts.length > 1 && (
          <div className="gift-tabs reveal d2" role="tablist" aria-label="Gift accounts" style={{ "--n": accounts.length, "--i": active } as React.CSSProperties}>
            <span className="gift-tabs-pill" aria-hidden />
            {accounts.map((acc, k) => {
              const { kind, name } = split(acc.bank);
              return (
                <button key={acc.bank + k} id={`gift-tab-${k}`} role="tab" aria-selected={k === active} aria-controls={`gift-card-${k}`}
                  className={k === active ? "on" : ""} onClick={() => setActive(k)}>
                  {kind && <small>{kind}</small>}
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className={`gift-cards gift-n${Math.min(accounts.length, 3)} reveal d2`}>
          {accounts.map((a, k) => {
            const hasNumber = /\d/.test(a.accountNumber);
            const { kind, name } = split(a.bank);
            return (
              <article key={a.bank + k} id={`gift-card-${k}`} role="tabpanel" aria-labelledby={`gift-tab-${k}`}
                className={`gift-card ${k === active ? "is-active" : ""}`}>
                <span className="gift-frame" aria-hidden />
                <span className="gift-watermark" aria-hidden><Monogram /></span>
                <div className="gift-body" key={k === active ? `on-${active}` : undefined}>
                  {kind && <p className="gift-kind">{kind}</p>}
                  <p className="gift-bank">{name}</p>

                  {a.qr ? (
                    <button type="button" className="gift-qr gift-qr-btn" onClick={() => setZoom(a)} aria-label={`Enlarge the ${name} QR code`}>
                      <i aria-hidden /><i aria-hidden /><i aria-hidden /><i aria-hidden />
                      <img src={a.qr} alt={`${name} QR code`} loading="lazy" />
                      <span className="gift-qr-hint" aria-hidden>
                        <svg viewBox="0 0 24 24"><path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" /></svg> Tap to enlarge
                      </span>
                    </button>
                  ) : (
                    <div className="gift-qr">
                      <i aria-hidden /><i aria-hidden /><i aria-hidden /><i aria-hidden />
                      <div className="gift-qr-empty"><Monogram /><span>QR code coming soon</span></div>
                    </div>
                  )}

                  {a.accountName.trim() && <><p className="gift-label">Account name</p><p className="gift-name">{a.accountName}</p></>}
                  <p className="gift-label">Account number</p>
                  <p className={`gift-num ${hasNumber ? "" : "is-soon"}`}>{a.accountNumber}</p>

                  {(hasNumber || a.qr) && (
                    <div className="gift-actions">
                      {hasNumber && <button className="gift-btn" onClick={() => copy(a)}><IconCopy /> Copy number</button>}
                      {a.qr && <a className="gift-btn gift-btn-ghost" href={a.qr} download={fileName(a.bank, a.qr)}>Save QR</a>}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <p className="gifts-note reveal">Your presence is the greatest gift of all.</p>
      </div>
      {zoom && <QrZoom account={zoom} onClose={() => setZoom(null)} onCopy={() => copy(zoom)} />}
      {toast.node}
    </section>
  );
}

function QrZoom({ account: a, onClose, onCopy }: { account: Account; onClose: () => void; onCopy: () => void }) {
  const [mounted, setMounted] = useState(false);
  const { kind, name } = split(a.bank);
  const hasNumber = /\d/.test(a.accountNumber);

  useEffect(() => {
    setMounted(true);
    document.body.classList.add("locked");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { document.body.classList.remove("locked"); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  if (!mounted) return null;
  return createPortal(
    <div className="qz" role="dialog" aria-modal="true" aria-label={`${name} QR code`} onClick={onClose}>
      <div className="qz-card" onClick={(e) => e.stopPropagation()}>
        <button className="rm-close" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        {kind && <p className="gift-kind">{kind}</p>}
        <p className="gift-bank">{name}</p>
        <img className="qz-img" src={a.qr} alt={`${name} QR code`} />
        {a.accountName.trim() && <p className="gift-name">{a.accountName}</p>}
        {hasNumber && <p className="gift-num">{a.accountNumber}</p>}
        <p className="qz-tip">Scan with your banking or e-wallet app, or save the QR and upload it there.</p>
        <div className="gift-actions">
          {hasNumber && <button className="gift-btn" onClick={onCopy}><IconCopy /> Copy number</button>}
          <a className="gift-btn gift-btn-ghost" href={a.qr} download={fileName(a.bank, a.qr)}>Save QR</a>
        </div>
      </div>
    </div>,
    document.body
  );
}
