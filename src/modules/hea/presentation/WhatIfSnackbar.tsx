import { ArrowUUpLeft } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useRef, useState } from "react";
import "./what-if-target.css";

/** How long the snackbar stays, and when it starts to fade, after it appears or is let go. */
const HIDE_AFTER = 3500;
const FADE_AFTER = HIDE_AFTER - 1200;

/**
 * "Diterapkan ke peringkat N · Urungkan · ✕" after Terapkan. It goes 3,5 s after it appears or
 * after the pointer last leaves it, fading over the last 1,2 s. While the pointer or keyboard focus
 * is on it, it stays, and comes back in full if it was fading. Mount it again for a new Terapkan.
 */
export function WhatIfSnackbar({
  rank,
  hidden = false,
  onUndo,
  onLeave,
}: {
  rank: number;
  /** Out of sight while a Skenario Tersimpan is open; its time keeps running. */
  hidden?: boolean;
  onUndo: () => void;
  /** Called when keyboard focus would be lost as the snackbar goes away from under it. */
  onLeave: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [fading, setFading] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Hidden, it can no longer be hovered or focused, so it is not held either.
  if (hidden && (hovered || focused)) {
    setHovered(false);
    setFocused(false);
  }
  const held = hovered || focused;
  useEffect(() => {
    if (!open || held) return;
    const fade = setTimeout(() => setFading(true), FADE_AFTER);
    const hide = setTimeout(() => setOpen(false), HIDE_AFTER);
    return () => {
      clearTimeout(fade);
      clearTimeout(hide);
    };
  }, [open, held]);
  const bar = useRef<HTMLDivElement>(null);
  const hold = (set: (value: boolean) => void) => () => {
    set(true);
    setFading(false);
  };
  // Keyboard focus on a button that disappears would fall back to the page.
  const leaving = () => !!bar.current?.querySelector(":focus-visible");

  if (!open || hidden) return null;
  return (
    <div
      ref={bar}
      className={`what-if-snackbar${fading ? " is-fading" : ""}`}
      role="status"
      onMouseEnter={hold(setHovered)}
      onMouseLeave={() => setHovered(false)}
      onFocus={hold(setFocused)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <span>Diterapkan ke peringkat {rank}</span>
      <button
        type="button"
        className="what-if-snackbar-action"
        onClick={() => {
          const keyboard = leaving();
          onUndo();
          if (keyboard) onLeave();
        }}
      >
        <ArrowUUpLeft size={16} aria-hidden="true" /> Urungkan
      </button>
      <button
        type="button"
        className="what-if-snackbar-close"
        aria-label="Tutup"
        onClick={() => {
          const keyboard = leaving();
          setOpen(false);
          if (keyboard) onLeave();
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
