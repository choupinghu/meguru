"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { DesignView } from "@/lib/charms";
import { charmColor, locationLabel, toCharmView } from "@/lib/charms";
import CharmThumb from "./CharmThumb";

/**
 * Discover, drawn as an omikuji (owner, 2026-12-02).
 *
 * On a desktop it lives in the panel: Discover puts the shrine's fortune box
 * there, hovering rattles it, and a click shakes it -- up and down, the way
 * one is really shaken -- until a stick comes out of the hole in its top. Then
 * a paper slip opens with a fortune and the charm that was drawn. "Wander
 * there" flies the map to the charm. "Draw again" folds the slip into a strip
 * and ties it to a rope across the top of the panel, as you would at a shrine,
 * then shakes for another; the knots stay on the rope while you keep drawing.
 *
 * On a phone the same box sits small in the map's corner (see MapExplorer): a
 * tap shakes it, the stick comes out and stays, and the map goes straight to
 * the charm. No slip there -- over the map, paper pulled the eye away from it,
 * and an overlay was too much in the way.
 *
 * The fortunes are only the kind ones -- this is a gift shop of a site, not a
 * shrine that will tell you your week is cursed. They are a game, not a claim
 * about the charm, so they are chosen at random (in the click handler, never
 * during render).
 */
export const FORTUNES = [
  { ja: "大吉", en: "Great blessing" },
  { ja: "吉", en: "Blessing" },
  { ja: "中吉", en: "Middle blessing" },
  { ja: "小吉", en: "Small blessing" },
  { ja: "末吉", en: "Blessing to come" },
] as const;

const DIGITS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
/** 1-99 in kanji numerals, for the slip: 17 is 十七, 40 is 四十. */
function kanjiNumber(n: number): string {
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${tens > 1 ? DIGITS[tens] : ""}${tens > 0 ? "十" : ""}${DIGITS[ones]}`;
}

/**
 * The box: a hexagonal prism seen a little from above -- three faces, a
 * six-sided top with the hole, metal bands, and the 御神籤 label -- with a
 * bamboo stick inside. The stick is clipped to the space above the hole, so
 * when it rises (.omikuji-stick, moved by CSS) it comes out of the hole rather
 * than from behind the box.
 */
export function OmikujiBox() {
  // Its own id for the clip. The phone's box and the panel's are both on the
  // page, and with a shared id every box used the first -- the phone's, hidden
  // on a desktop, where a hidden clip clips nothing and the stick floated in
  // front of the box.
  const clipId = `omikuji-hole-${useId().replace(/:/g, "")}`;
  return (
    <svg className="omikuji-model" viewBox="0 0 100 150" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="-80" width="100" height="111" />
        </clipPath>
      </defs>
      <path className="kuji-face-l" d="M18 31L34 41V141L18 131Z" />
      <path className="kuji-face-c" d="M34 41H66V141H34Z" />
      <path className="kuji-face-r" d="M66 41L82 31V131L66 141Z" />
      <path className="kuji-band" d="M18 37L34 47H66L82 37V41L66 51H34L18 41ZM18 123L34 133H66L82 123V127L66 137H34L18 127Z" />
      <path className="kuji-top" d="M18 31L34 21H66L82 31L66 41H34Z" />
      <ellipse className="kuji-hole" cx="50" cy="31" rx="6" ry="2.4" />
      <rect className="kuji-label" x="39" y="58" width="22" height="64" rx="1.5" />
      <text className="kuji-label-text" x="50" y="74">御</text>
      <text className="kuji-label-text" x="50" y="93">神</text>
      <text className="kuji-label-text" x="50" y="112">籤</text>
      <g clipPath={`url(#${clipId})`}>
        <g className="omikuji-stick">
          <rect className="kuji-stick" x="47" y="31" width="6" height="96" rx="2.5" />
          <rect className="kuji-stick-tip" x="47" y="31" width="6" height="9" rx="2.5" />
        </g>
      </g>
    </svg>
  );
}

/** The number on a charm's stick: the same charm always draws the same one. */
function stickNumber(design: DesignView): string {
  return kanjiNumber((design.id % 99) + 1);
}

type Phase = "idle" | "shake" | "stick" | "slip" | "fold";

export default function Omikuji({
  design,
  fortune,
  shaken = false,
  tied = 0,
  onGo,
  onAgain,
}: {
  design: DesignView;
  fortune: number;
  /** Already asked for (Draw again): start shaking rather than wait. */
  shaken?: boolean;
  /** Slips already folded and tied to the rope this time round. */
  tied?: number;
  onGo: () => void;
  onAgain: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(shaken ? "shake" : "idle");
  const goRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (phase !== "shake" && phase !== "stick") return;
    const t = window.setTimeout(
      () => setPhase(phase === "shake" ? "stick" : "slip"),
      phase === "shake" ? 900 : 650
    );
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase === "slip") goRef.current?.focus();
  }, [phase]);

  const shake = () => {
    // Reduced motion: no shaking, straight to the slip.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase(reduce ? "slip" : "shake");
  };

  const f = FORTUNES[fortune] ?? FORTUNES[0];
  const number = stickNumber(design);

  // Draw again: fold the slip and tie it on, then draw. Reduced motion skips
  // the folding and draws at once.
  const again = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onAgain();
      return;
    }
    setPhase("fold");
  };
  useEffect(() => {
    if (phase !== "fold") return;
    const t = window.setTimeout(onAgain, 1150);
    return () => window.clearTimeout(t);
  }, [phase, onAgain]);

  // The rope across the top of the panel, with a knot for every slip tied on;
  // the one being folded now joins it as it arrives.
  const knots = tied + (phase === "fold" ? 1 : 0);
  const rope =
    knots > 0 ? (
      <div className="omikuji-rope" aria-hidden="true">
        {Array.from({ length: knots }, (_, i) => (
          <svg
            key={i}
            className={`omikuji-knot${phase === "fold" && i === knots - 1 ? " is-new" : ""}`}
            viewBox="0 0 14 34"
          >
            <path className="kuji-knot-paper" d="M4 6H10V30L7 33L4 30Z" />
            <path className="kuji-knot-tie" d="M2.5 4.5Q7 9 11.5 4.5M3 9H11" />
          </svg>
        ))}
      </div>
    ) : null;

  if (phase !== "slip" && phase !== "fold") {
    return (
      <div className="omikuji">
        {rope}
        <button
          type="button"
          className={`omikuji-draw is-${phase}`}
          onClick={phase === "idle" ? shake : undefined}
          aria-label="Shake the omikuji box to draw a charm"
        >
          <OmikujiBox />
        </button>
        <p className="omikuji-hint">
          {phase === "idle" ? "Shake the box to draw a charm" : "\u00a0"}
        </p>
      </div>
    );
  }

  return (
    <div className="omikuji">
      {rope}
      <div
        className={`omikuji-slip${phase === "fold" ? " is-folding" : ""}`}
        style={{ "--rc": charmColor(toCharmView(design)) } as React.CSSProperties}
      >
        <div className="omikuji-slip-head">
          <span className="omikuji-no">第{number}番</span>
          <span className="omikuji-fortune">{f.ja}</span>
          <span className="omikuji-fortune-en">{f.en}</span>
        </div>
        <div className="omikuji-charm">
          <CharmThumb charm={toCharmView(design)} />
          <div className="omikuji-charm-name">{design.name}</div>
          {design.nameJa ? <div className="omikuji-charm-ja">{design.nameJa}</div> : null}
          <div className="omikuji-charm-place">{locationLabel(design)}</div>
        </div>
        <div className="omikuji-actions">
          <button
            type="button"
            className="omikuji-go"
            ref={goRef}
            onClick={onGo}
            disabled={phase === "fold"}
          >
            Wander there
          </button>
          <button
            type="button"
            className="omikuji-again"
            onClick={again}
            disabled={phase === "fold"}
          >
            Draw again
          </button>
        </div>
      </div>
    </div>
  );
}
