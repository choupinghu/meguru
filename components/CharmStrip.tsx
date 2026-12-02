"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { DesignView } from "@/lib/charms";
import { charmColor, locationLabel, toCharmView } from "@/lib/charms";
import { PREFECTURES } from "@/lib/prefectures";
import CharmThumb from "./CharmThumb";

/**
 * A translucent, swipeable band of charms along the bottom of the map, shown
 * only on small screens (see `.strip` in globals.css).
 *
 * It replaces the drill-down panel on a phone. The panel works on a desktop
 * because it sits *beside* the map; stacked below it on a 393px screen the two
 * could never be seen at once, and a region's charms became a vertical list
 * several screens tall -- which defeated the point of a map you drill into.
 * Laid sideways over the map's own bottom edge the same content costs no
 * vertical space at all, and a whole region is one swipe rather than one scroll
 * per charm.
 *
 * Two stages, both inside the band, so the map never moves under you:
 *
 *   swipe            -- changes which charm is centred. Nothing else.
 *   tap the centre   -- flies the map to its prefecture.
 *   tap a neighbour  -- centres it, so a mis-registered swipe cannot fling
 *                       you anywhere.
 *
 * Once the map is at the centred charm's prefecture -- after that tap, after
 * Discover, or swiping within the prefecture -- its card is simply there: the
 * Japanese name, two lines of story, a button to the full record. It used to
 * take a second tap to open, which only made you ask twice (owner,
 * 2026-12-02). A charm with no prefecture has nowhere to fly, so its tap opens
 * the card instead, and that card can be closed.
 *
 * The card is drawn under the map's buttons (`cardSlot`), not over the map
 * (owner, 2026-12-02): a full-screen overlay hid the map it sat beside, and
 * the later popup growing up from the band still covered its lower half --
 * the very prefecture the first tap had just flown to.
 *
 * The centre item is the selected one. CSS can snap the track but cannot tell
 * which item is centred, so an IntersectionObserver watches a narrow band down
 * the middle and marks whatever sits in it.
 *
 * Swiping deliberately does NOT move the map: every swipe animating the map
 * would make the thing restless, and the map is the stable frame you read the
 * band against.
 */
export default function CharmStrip({
  charms,
  focusId,
  seed = 0,
  sweep = false,
  shuffle = false,
  focusedCode = null,
  onFocusPrefecture,
  cardSlot = null,
}: {
  charms: DesignView[];
  /** A charm chosen elsewhere (Discover, or a card in the panel) -- scrolled to
   * the centre so the band and the rest of the page agree on the selection. */
  focusId?: number | null;
  /** Randomise the order. Wanted for the top-level pool, where the band is an
   * invitation to wander; never for a drill-down, where an order that reshuffles
   * as you navigate reads as a bug. */
  shuffle?: boolean;
  /** Changes every time the visitor moves the map. Re-rotates the charms, so
   * entering a region twice does not put the same charm under you -- which the
   * charms themselves cannot signal, since re-entering hands down exactly the
   * same ones. */
  seed?: number;
  /** The focused charm arrived from Discover, so sweep the whole band to reach
   * it rather than scrolling the short way. Not set for the two-stage tap,
   * which focuses a charm already under the thumb. */
  sweep?: boolean;
  /** The prefecture the map is currently focused on, or null. Decides whether a
   * tap on the centred charm focuses the map or opens the record. */
  focusedCode?: number | null;
  /** Fly the map to this charm's prefecture, opening nothing. */
  onFocusPrefecture?: (design: DesignView) => void;
  /** Where to draw the opened charm's card -- an element under the map's
   * buttons. Without one it is drawn in place. */
  cardSlot?: HTMLElement | null;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [centreId, setCentreId] = useState<number | null>(
    charms[Math.floor((charms.length - 1) / 2)]?.id ?? null
  );
  // Randomness after mount, never during render: the server and the first
  // client render must agree or hydration complains.
  // Tagged with the CONTENTS it was built from, not the array identity. The
  // parent rebuilds this array on unrelated state changes -- selecting a charm
  // recomputes the panel view -- so an identity tag stopped matching moments
  // after it was set and the band silently fell back to the unrotated order.
  // That is why a three-charm region still opened on the same charm most of the
  // time even though the rotation was running every single entry.
  const key = `${seed}:${charms.map((c) => c.id).join(",")}`;

  // What the card was opened against, rather than a bare boolean, so it closes
  // by derivation whenever that changes -- no effect, and no frame where the
  // last charm's record hangs over a new one.
  //
  // The focused charm is part of it. Keying on the list alone was not enough:
  // Discover hands back the same top-level pool it was already showing, so the
  // key never changed and a record stayed open across the jump. The next tap
  // then closed the old record instead of opening the new charm, which is what
  // made tapping the middle charm feel like it did the wrong thing at random.
  const openKey = `${key}:${focusId ?? ""}`;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const expanded = openedFor === openKey;
  const setExpanded = useCallback(
    (next: boolean) => setOpenedFor(next ? openKey : null),
    [openKey]
  );
  const [order, setOrder] = useState<{ key: string; list: DesignView[] } | null>(null);
  useEffect(() => {
    if (charms.length < 2) return;
    let next: DesignView[];
    if (shuffle) {
      next = [...charms];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
    } else {
      // A drill-down is rotated, not shuffled. Picking a random opening index
      // instead could not give a three-charm region any variety at all: with
      // both ends ruled out -- an end centres with nothing beside it -- index 1
      // was the only legal slot, so Tōhoku and Hokkaidō opened on the same
      // charm every single time. Rotating moves a different charm into the
      // middle while the charms keep their cyclic order, so the band stays
      // balanced and still changes between visits.
      const by = 1 + Math.floor(Math.random() * (charms.length - 1));
      next = [...charms.slice(by), ...charms.slice(0, by)];
    }
    // Deferred a frame rather than set synchronously: the state is not
    // synchronising an external system, it is a one-off reorder, and setting
    // it inside the effect body cascades a second render before paint.
    const id = requestAnimationFrame(() => setOrder({ key, list: next }));
    return () => cancelAnimationFrame(id);
  }, [charms, key, shuffle]);

  const ordered = order?.key === key ? order.list : charms;

  // For a Discover, rotate so the pick sits deep in the band. The scroll then
  // starts from the beginning and runs the whole collection past on the way,
  // which is the same reason the desktop rail does it: Discover should look
  // like it reached across everything to find this one.
  const list = useMemo(() => {
    if (!sweep || focusId == null) return ordered;
    const at = ordered.findIndex((c) => c.id === focusId);
    if (at < 0) return ordered;
    const deep =
      ordered.length >= 12 ? ordered.length - 6 : Math.floor((ordered.length - 1) / 2);
    const by = (at - deep + ordered.length) % ordered.length;
    return by === 0 ? ordered : [...ordered.slice(by), ...ordered.slice(0, by)];
  }, [ordered, sweep, focusId]);

  const setTrack = useCallback((node: HTMLDivElement | null) => {
    trackRef.current = node;
  }, []);

  // The centre is whichever item's midpoint is nearest the track's, measured
  // outright. An IntersectionObserver watching a narrow band down the middle
  // did this before and was subtly wrong: during a fast flick several items
  // report intersecting in one callback and the last entry won, so the enlarged
  // frame could settle on a charm that was not the one under the middle.
  // offsetLeft/offsetWidth are layout values, unaffected by the scale
  // transform, which is exactly what should be measured here.
  // The single source of truth for which charm is focused: whatever is actually
  // nearest the middle of the track. Both the scroll listener and the opening
  // position call this, so the enlarged tile can never disagree with the tile
  // under the centre -- computing the two separately let them drift apart
  // whenever the scroll landed somewhere other than the index that asked for
  // it. offsetLeft/offsetWidth are layout values, unaffected by the scale
  // transform, which is exactly what should be measured here.
  const pickCentre = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const mid = track.scrollLeft + track.clientWidth / 2;
    let bestId: number | null = null;
    let bestDistance = Infinity;
    track.querySelectorAll<HTMLElement>("[data-id]").forEach((el) => {
      const distance = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestId = Number(el.dataset.id);
      }
    });
    if (bestId != null) setCentreId(bestId);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let raf = 0;
    const onScroll = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          pickCentre();
        });
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [list, pickCentre]);

  // Scrolls the track itself, never `scrollIntoView`. That also scrolls every
  // scrollable ancestor (the page included), and a smooth one inside a
  // mandatory-snap track is what froze the band on an iPhone: entering a
  // prefecture by tapping a charm called it on a list that had just been
  // swapped in, the programmatic scroll never settled, and Safari swallowed
  // every drag and tap after it (2026-11-09). `instant` is for placing a band
  // that has just changed, which should already be there on first paint.
  const centreOn = useCallback((id: number, instant = false) => {
    const track = trackRef.current;
    const el = track?.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!track || !el) return;
    const smooth =
      !instant && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({
      left: el.offsetLeft + el.offsetWidth / 2 - track.clientWidth / 2,
      behavior: smooth ? "smooth" : "auto",
    });
  }, []);

  // A new list always opens on its middle charm, which keeps charms on both
  // sides of the focused one wherever the list is long enough. The variety
  // comes from the rotation above moving a different charm into that middle
  // slot, not from moving the slot around.
  //
  // Randomness lives in the effect, never in render: the server and the first
  // client render both use the middle, and the rotation arrives afterwards.
  //
  // Resetting at all matters: the track is the same DOM node across a
  // drill-down, so its scroll position otherwise survives into a shorter list.
  // Going from the 34-charm pool to a 7-charm region left the band clamped at
  // the far end, showing the last charm and three blanks.
  useEffect(() => {
    if (focusId != null) return;
    const track = trackRef.current;
    if (!track) return;
    const opening = list[Math.floor((list.length - 1) / 2)];
    const el = opening
      ? track.querySelector<HTMLElement>(`[data-id="${opening.id}"]`)
      : null;
    // Set outright rather than glided: this is the band's opening position, so
    // it should already be there on the first paint. Discover is the case that
    // wants travel, and it comes in through focusId below, which scrolls.
    track.scrollLeft = el ? el.offsetLeft + el.offsetWidth / 2 - track.clientWidth / 2 : 0;
    // Read the position back rather than assuming it took: the browser clamps
    // to the track's scrollable range, so the charm that ends up centred is not
    // always the one that was asked for.
    const id = requestAnimationFrame(pickCentre);
    return () => cancelAnimationFrame(id);
  }, [list, focusId, pickCentre]);

  // A selection made elsewhere pulls the band to it. Discover sweeps; anything
  // else is placed outright. This runs when the list or the focus changes --
  // the band has just been rebuilt, often from a charm tapped in it a moment
  // ago -- so there is no travel worth animating, and an animated scroll here is
  // exactly what an iPhone failed to finish (see centreOn).
  useEffect(() => {
    if (focusId == null) return;
    const track = trackRef.current;
    const el = track?.querySelector<HTMLElement>(`[data-id="${focusId}"]`);
    if (!sweep || !track || !el) {
      centreOn(focusId, true);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      centreOn(focusId, true);
      return;
    }

    const target = el.offsetLeft + el.offsetWidth / 2 - track.clientWidth / 2;
    const max = track.scrollWidth - track.clientWidth;
    const to = Math.max(0, Math.min(max, target));

    // Mandatory snapping pulls the track to the nearest charm on every frame of
    // a hand-driven scroll, which turns the sweep into a stutter. Off for the
    // duration, restored when it lands so a thumb still snaps normally.
    const snap = track.style.scrollSnapType;
    track.style.scrollSnapType = "none";
    track.scrollLeft = 0;

    const DURATION = 900;
    const started = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / DURATION);
      track.scrollLeft = to * (1 - Math.pow(1 - t, 3));
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        track.style.scrollSnapType = snap;
      }
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      track.style.scrollSnapType = snap;
    };
  }, [focusId, list, centreOn, sweep]);

  // The card shows whenever the map is at the centred charm's own prefecture;
  // `expanded` is only for a charm with no prefecture, opened by its tap.
  const centreDesign = list.find((c) => c.id === centreId) ?? list[0];
  const atItsPrefecture =
    focusedCode != null && centreDesign?.prefectureCode === focusedCode;
  const showCard = atItsPrefecture || expanded;

  // Under the buttons, the card can land below the screen's edge; bring it up
  // just far enough to read.
  useEffect(() => {
    if (!showCard || !cardSlot) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cardSlot.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [showCard, cardSlot]);

  // Escape closes a card that can be closed, matching every other dismissable
  // thing on the site.
  useEffect(() => {
    if (!expanded || atItsPrefecture) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, atItsPrefecture, setExpanded]);

  if (list.length === 0) return null;
  const centre = list.find((c) => c.id === centreId) ?? list[0];

  // The place beside the name says only what the map's trail (全国・中部・山梨)
  // does not: inside the charm's own prefecture that is the city, and anywhere
  // wider it is the prefecture. Collabs and placeless charms keep their full
  // label -- the trail has nothing to say about them. The whole label used to
  // run "Name · PREFECTURE · CITY" and spill past a phone's width.
  const rawPlace =
    centre.isCollab || centre.prefectureCode == null
      ? locationLabel(centre)
      : focusedCode === centre.prefectureCode
        ? (centre.city ?? "")
        : PREFECTURES[centre.prefectureCode]
          ? `${PREFECTURES[centre.prefectureCode].en} ${PREFECTURES[centre.prefectureCode].ja}`
          : locationLabel(centre);
  // Kanji before English, as on the trail above (owner, 2026-11-10): the data
  // writes places "Uenohara 上野原", so split at the first Japanese character
  // and lead with that part. Places with no Japanese (a collab's brand) pass
  // through unchanged.
  const jaAt = rawPlace.search(/[぀-ヿ㐀-鿿]/);
  const place =
    jaAt > 0
      ? `${rawPlace.slice(jaAt).trim()} ${rawPlace.slice(0, jaAt).trim()}`
      : rawPlace;

  // A charm the map is not yet showing, and can show. One with no prefecture
  // has nothing to fly to, so it opens on the first tap rather than swallowing
  // one that appears to do nothing.
  const needsFocus = (design: DesignView) =>
    Boolean(onFocusPrefecture) &&
    design.prefectureCode != null &&
    focusedCode !== design.prefectureCode;

  const card = showCard ? (
    <div
      className="strip-card"
      style={{ "--rc": charmColor(toCharmView(centre)) } as React.CSSProperties}
    >
      {/* Only what is not already on screen. The cut-out is the centred
          carousel card, and the name and place are in the label above it --
          repeating either would make the card twice the size to say the same
          thing. The Japanese name is the one identity line the map view shows
          nowhere else, so it leads, with the way to the full record beside it
          as a button rather than a trailing arrow (owner, 2026-12-02). */}
      <div className="strip-card-head">
        <span className="cja">{centre.nameJa ?? centre.name}</span>
        <Link href={`/charm/${centre.id}`} className="strip-more">
          Full record
        </Link>
        {atItsPrefecture ? null : (
          <button
            type="button"
            className="strip-close"
            onClick={() => setExpanded(false)}
            aria-label="Close this charm"
          >
            <span aria-hidden="true">⌄</span>
          </button>
        )}
      </div>
      {centre.story ? <p className="strip-card-story">{centre.story}</p> : null}
    </div>
  ) : null;

  return (
    <div className={`strip${showCard ? " is-open" : ""}`}>
      {cardSlot ? (card ? createPortal(card, cardSlot) : null) : card}
      <div className="strip-label" aria-live="polite">
        <b>{centre.name}</b>
        {place ? <span>{place}</span> : null}
      </div>
      {/* Keyed on the list's contents, so every new list -- a drill into a
          region or prefecture, a Discover, a step back -- gets a fresh scroll
          container. iOS Safari would otherwise keep the one whose contents were
          swapped and whose scrollLeft/snap were set from script, and that
          scroller stopped answering a finger drag (2026-11-09: stuck after
          entering a prefecture, and after Discover, until a reload). A rotation
          within the same list keeps the key, so it does not remount. */}
      <div className="strip-track" key={key} ref={setTrack}>
        {list.map((design) => {
          const isCentre = design.id === centreId;
          return (
            <button
              key={design.id}
              type="button"
              data-id={design.id}
              className={`strip-item${isCentre ? " is-centre" : ""}`}
              style={{ "--rc": charmColor(toCharmView(design)) } as React.CSSProperties}
              aria-label={
                !isCentre
                  ? `${design.name} — bring to centre`
                  : needsFocus(design)
                    ? `${design.name} — show its prefecture on the map`
                    : design.prefectureCode != null
                      ? design.name
                      : `${design.name} — open this charm`
              }
              onClick={() => {
                if (!isCentre) {
                  setExpanded(false);
                  centreOn(design.id);
                  return;
                }
                // Tapping a charm never skips the map: it flies to its
                // prefecture -- the step a desktop reader gets by clicking the
                // prefecture before picking a card -- and arriving there is
                // what shows its card. Already there, the card is showing.
                if (needsFocus(design)) {
                  onFocusPrefecture?.(design);
                  return;
                }
                if (design.prefectureCode != null) return;
                setExpanded(!expanded);
              }}
            >
              <CharmThumb charm={toCharmView(design)} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
