"use client";

import { useEffect, useState } from "react";

/**
 * One authenticated image from the audit routes, as an object URL plus its headers.
 *
 * ⚠️ NOT `<img src="/api/...">`, AND NOT SWR. These routes answer with image BYTES and put the
 * geometry a caller needs — the render width, the section height — in headers, so the response has
 * to be read rather than handed to the browser. Fetching to a blob is what makes those headers
 * reachable at all.
 *
 * ⚠️ THE OBJECT URL IS REVOKED ON THE WAY OUT. A page audit can draw a dozen of these (a crop per
 * finding, plus both full pages) and each one holds its blob in memory until it is released.
 * Skipping this leaks the whole page image every time the owner opens a different audit.
 *
 * Absence is the normal case here, never an error: an old audit has no stored picture, and a
 * whole-page finding has no one screen to show. Callers render nothing rather than an alarm.
 */
export default function usePageImage(url, { headers = [] } = {}) {
  const [image, setImage] = useState(null);
  const [state, setState] = useState(url ? "loading" : "idle");

  // The header list is an array literal at most call sites, so a new identity every render. Joined
  // into a string, the effect re-runs only when the ASKED-FOR headers actually change.
  const headerKey = headers.join(",");

  useEffect(() => {
    if (!url) {
      setImage(null);
      setState("idle");
      return undefined;
    }
    let alive = true;
    let objectUrl = null;
    setState("loading");

    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          // 410 is the capture host expiring a link — expected, not a failure. Both end as "gone".
          if (alive) setState(res.status === 410 || res.status === 404 ? "gone" : "error");
          return;
        }
        const blob = await res.blob();
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        const meta = Object.fromEntries(headerKey.split(",").filter(Boolean).map((h) => [h, res.headers.get(h)]));
        setImage({ src: objectUrl, ...meta });
        setState("ready");
      } catch {
        if (alive) setState("error");
      }
    })();

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, headerKey]);

  return { image, state };
}
