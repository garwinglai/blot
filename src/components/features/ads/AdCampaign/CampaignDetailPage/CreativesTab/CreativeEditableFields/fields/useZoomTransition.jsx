"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";

const FLY = { duration: 0.36, ease: [0.32, 0.72, 0, 1] };
const FADE_MS = 200;

/**
 * The thumbnail-to-viewer zoom for AssetViewerModal: the picture grows out of the thumbnail that
 * was clicked, and shrinks back into it on close.
 *
 * ⚠️ TRANSFORM AND CLIP ONLY, NEVER left/top/width/height. A stand-in (`ZoomGhost`) is laid out
 * ONCE at the picture's final painted rect, then scaled down onto the thumbnail and clipped to its
 * square crop. Only transform and clip-path animate, so no frame re-lays-out the page or
 * re-rasterises a full-size image. Animating the box itself is what flickered.
 *
 * ⚠️ IT STARTS ON THE CLICK, NOT ON onLoad. The end rect is measured in a layout effect from the
 * stage box and the THUMBNAIL's natural size (already loaded), so the first painted frame already
 * has the picture sitting on the thumbnail. Waiting for the big image's load left a frame of
 * empty viewer and then a pop.
 *
 * ⚠️ IT STARTS AS DIM AS THE THUMBNAIL. A chat redraft card fades its Current side and its
 * unticked rows, and a stand-in at full strength jumped brighter on the first frame. The
 * thumbnail is hidden while its picture is out, so it reads as moved, not copied.
 *
 * ⚠️ NOTHING MOVES UNTIL THE STAND-IN HAS DECODED. It is a new <img> drawn at full size, and a
 * large redraft PNG takes a few frames to decode. Hiding the thumbnail before then left an empty
 * slot for those frames, which was the blink on open (close never had it: the stand-in is
 * already decoded by then). So the thumbnail stays until `img.decode()` resolves, and the
 * thumbnail hides and the flight starts on the same frame.
 *
 * ⚠️ THE STAND-IN IS THE PICTURE FOR THE WHOLE VISIT. THERE IS NO HANDOFF. It used to land and
 * swap for the viewer's real <img>, and that swap was the last blink: the real image had LOADED
 * but, hidden the whole time, had not DECODED, so its first visible frame could paint blank. Now
 * the real <img> stays invisible (it only gives the layout and the size readout), the stand-in
 * that flew in is what the owner looks at, and the same decoded element flies back on close. A
 * window resize re-lays it at the new painted rect.
 *
 * Falls back to a plain fade: a video, no thumbnail to return to, or reduced motion.
 * `onClose` runs only once the shrink has landed, so the parent keeps the modal mounted through it.
 */
export function useZoomTransition(viewing, onClose, isVideo) {
  const reduce = useReducedMotion();
  const imgRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [flight, setFlight] = useState(null); // { url, box, thumb, out }
  const [standIn, setStandIn] = useState(false); // the stand-in, not the real <img>, is on screen

  const plan = useCallback((out) => {
    const origin = viewing?.origin;
    const thumbImg = origin?.querySelector?.("img");
    if (reduce || isVideo || !origin?.isConnected || !imgRef.current || !thumbImg?.naturalWidth) return null;
    return {
      url: viewing.url,
      box: paintedRect(imgRef.current, thumbImg.naturalWidth / thumbImg.naturalHeight),
      thumb: rectOf(origin),
      opacity: effectiveOpacity(origin),
      out,
    };
  }, [viewing, reduce, isVideo]);

  // Before the first paint: park the stand-in on the thumbnail and hide the real picture.
  useLayoutEffect(() => {
    if (!viewing) return;
    const next = plan(false);
    setFlight(next);
    setStandIn(Boolean(next));
    const origin = viewing.origin;
    // Whatever ends the visit, the thumbnail comes back. It is hidden in `onReady`, not here.
    return () => { if (origin?.style) origin.style.visibility = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened picture
  }, [viewing?.url]);

  // Two frames, so the browser paints the modal at 0 before the fade starts.
  useEffect(() => {
    if (!viewing) return undefined;
    let inner = 0;
    const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setVisible(true)); });
    return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
  }, [viewing?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  const requestClose = useCallback(() => {
    setVisible(false);
    const back = plan(true);
    if (back) {
      setFlight(back);
      setStandIn(true);
    } else {
      // Nothing to fly back into. The real picture takes over so it fades with the panel,
      // instead of a stand-in hanging unfaded above the modal.
      setFlight(null);
      setStandIn(false);
      setTimeout(() => onClose?.(), FADE_MS);
    }
  }, [plan, onClose]);

  const onLanded = useCallback(() => {
    if (!flight?.out) return;
    setFlight(null);
    if (viewing?.origin?.style) viewing.origin.style.visibility = "";
    onClose?.();
  }, [flight, viewing, onClose]);

  // The stand-in is the picture while the viewer is up, so it follows the viewer on a resize.
  useEffect(() => {
    if (!flight || flight.out) return undefined;
    const onResize = () => setFlight((f) => (f && !f.out ? plan(false) || f : f));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [flight, plan]);

  const onReady = useCallback(() => {
    if (viewing?.origin?.style) viewing.origin.style.visibility = "hidden";
  }, [viewing]);

  return {
    imgRef, visible, requestClose,
    // The real picture shows only when nothing flew (video, reduced motion, no thumbnail).
    showReal: !standIn,
    ghostNode: flight ? <ZoomGhost {...flight} onReady={onReady} onDone={onLanded} /> : null,
  };
}

function ZoomGhost({ url, box, thumb, opacity, out, onReady, onDone }) {
  const onThumb = { ...thumbPose(box, thumb), opacity };
  const full = { x: 0, y: 0, scale: 1, opacity: 1, clipPath: "inset(0px 0px 0px 0px round 0px)" };
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const go = () => { if (live) setReady(true); };
    // decode() rejects on a broken image; fly anyway rather than hang on the thumbnail.
    (ref.current?.decode?.() || Promise.resolve()).then(go, go);
    return () => { live = false; };
  }, []);
  // The thumbnail hides in the same commit that shows the stand-in, so no frame has neither.
  useLayoutEffect(() => {
    if (ready) onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return createPortal(
    <motion.img
      ref={ref}
      src={url}
      alt=""
      aria-hidden="true"
      className="pointer-events-none fixed z-[110] will-change-transform"
      style={{ ...box, transformOrigin: "0 0", visibility: ready ? "visible" : "hidden" }}
      initial={out ? full : onThumb}
      animate={!ready ? onThumb : out ? onThumb : full}
      transition={FLY}
      onAnimationComplete={onDone}
    />,
    document.body,
  );
}

/**
 * The transform that lays the full picture over the thumbnail as object-cover draws it: scaled to
 * cover, centred, and clipped to the thumbnail's own box and corner radius. The clip is in the
 * picture's own pixels, so it is divided by the scale.
 */
function thumbPose(box, thumb) {
  const scale = Math.max(thumb.width / box.width, thumb.height / box.height);
  const insetX = (box.width - thumb.width / scale) / 2;
  const insetY = (box.height - thumb.height / scale) / 2;
  return {
    x: thumb.left + thumb.width / 2 - (box.width * scale) / 2 - box.left,
    y: thumb.top + thumb.height / 2 - (box.height * scale) / 2 - box.top,
    scale,
    clipPath: `inset(${insetY}px ${insetX}px ${insetY}px ${insetX}px round ${6 / scale}px)`,
  };
}

/** The opacity the thumbnail is actually drawn at: its own times every faded wrapper above it. */
function effectiveOpacity(el) {
  let o = 1;
  for (let n = el; n && n !== document.body; n = n.parentElement) o *= Number(getComputedStyle(n).opacity) || 1;
  return o;
}

function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** Where object-contain paints a picture of this aspect inside the viewer's <img> box. */
function paintedRect(img, ratio) {
  const box = rectOf(img);
  const wide = ratio > box.width / box.height;
  const width = wide ? box.width : box.height * ratio;
  const height = wide ? box.width / ratio : box.height;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}
