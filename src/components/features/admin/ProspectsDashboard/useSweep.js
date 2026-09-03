"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Drives the batched sweep and the batched Instagram resolve from the browser.
 *
 * ⚠️ THE LOOP LIVES IN THE CLIENT ON PURPOSE. A serverless function is capped at
 * 300s and reaching 1000 advertisers takes several minutes of provider calls, so
 * the work has to be chopped up. Keeping the cursor here means a batch that
 * fails has still banked every row it wrote, and the next press resumes rather
 * than restarts.
 */
export function useSweep(onProgress) {
  const [running, setRunning] = useState(null); // 'sweep' | 'instagram' | null
  const [status, setStatus] = useState("");
  const [error, setError] = useState(null);
  // A ref, not state: the loop reads it between awaits and must see the value
  // set by a click that happened mid-flight, which a stale closure would miss.
  const stop = useRef(false);

  const post = async (url, body) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
    return json;
  };

  const runSweep = useCallback(async (listId, target) => {
    setRunning("sweep"); setError(null); stop.current = false;
    let state = {};
    try {
      for (;;) {
        const r = await post("/api/admin/prospects/sweep", { listId, state, target });
        state = r.state;
        setStatus(`${r.total} businesses found${r.keyword ? ` — sweeping "${r.keyword}"` : ""}`);
        if (r.done || stop.current) {
          setStatus(r.exhausted && r.total < target
            ? `Keywords exhausted at ${r.total} businesses. Add more seed keywords to go further.`
            : `Done. ${r.total} businesses.`);
          break;
        }
      }
      await onProgress?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(null);
    }
  }, [onProgress]);

  const runInstagram = useCallback(async (listId, max) => {
    setRunning("instagram"); setError(null); stop.current = false;
    let done = 0, found = 0;
    try {
      while (done < max && !stop.current) {
        const r = await post("/api/admin/prospects/instagram", { listId, limit: 8 });
        if (!r.attempted) break;
        done += r.attempted; found += r.resolved;
        setStatus(`Checked ${done} of ${max} — ${found} handles found`);
        if (!r.remaining) break;
      }
      setStatus(`Checked ${done}. Found ${found} Instagram accounts.`);
      await onProgress?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(null);
    }
  }, [onProgress]);

  /**
   * Read business websites for TikTok / LinkedIn / Instagram.
   *
   * ⚠️ SLOWER THAN IT LOOKS AND THAT IS DELIBERATE. Each batch fetches ten real
   * websites sequentially, so ~1,000 businesses is roughly 25 minutes. Firing
   * them in parallel would get us rate-limited and lose more coverage than the
   * time it saves. The counter moves the whole way, and Stop works.
   */
  const runSocials = useCallback(async (listId, max) => {
    setRunning("socials"); setError(null); stop.current = false;
    let done = 0, ig = 0, tt = 0, li = 0;
    try {
      while (done < max && !stop.current) {
        const r = await post("/api/admin/prospects/socials", { listId, limit: 10 });
        if (!r.attempted) break;
        done += r.attempted; ig += r.instagram; tt += r.tiktok; li += r.linkedin;
        setStatus(`Read ${done} of ${max} websites — ${ig} Instagram, ${tt} TikTok, ${li} LinkedIn`);
        if (!r.remaining) break;
      }
      setStatus(`Read ${done} websites. Found ${ig} Instagram, ${tt} TikTok, ${li} LinkedIn.`);
      await onProgress?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(null);
    }
  }, [onProgress]);

  return { running, status, error, runSweep, runInstagram, runSocials, stop: () => { stop.current = true; } };
}
