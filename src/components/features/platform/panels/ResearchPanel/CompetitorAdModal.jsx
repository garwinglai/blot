"use client";

import { useRef } from "react";
import { ArrowTopRightOnSquareIcon, BookmarkIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import Button from "@/components/ui/Button/Button";
import Modal from "@/components/ui/Modal/Modal";
import { BrandLogo, PlatformLinks, StatusLine } from "./adShared";
import { cardImageUrl, useMediaSrc } from "./media";
import ResearchVideo from "./ResearchVideo";

/** One labelled line of the advertiser's own copy. */
function CopyField({ label, text, className = "text-sm text-ink" }) {
  if (!text) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-medium text-slate">{label}</p>
      <p className={`${className} leading-relaxed whitespace-pre-line`}>{text}</p>
    </div>
  );
}

/**
 * The creative, at its real shape and its real resolution.
 *
 * ⚠️ TWO IMAGES, AND THE THUMB IS THE ONE THAT DECIDES THE BOX. The card behind
 * this modal already drew the thumb, so it paints from cache on the same frame
 * the modal opens and gives the container its shape with nothing to jump from.
 * The full-resolution original is a megabyte or two — which is exactly why the
 * wall never touches it — and simply appears on top once it decodes. If it never
 * does, what stays on screen is a readable ad rather than an empty box.
 *
 * ⚠️ AND ONLY WHEN THEY ARE DIFFERENT URLS. A video's poster frame is already
 * display-sized, so extractCreative points both at it; stacking it on itself
 * would be a second decode of the same bytes for no pixels.
 */
function Creative({ ad, innerRef }) {
  const thumbUrl = cardImageUrl(ad);
  const thumb = useMediaSrc(thumbUrl);
  const full = useMediaSrc(ad.creative_image_url !== thumbUrl ? ad.creative_image_url : null);
  const video = useMediaSrc(ad.creative_video_url);

  return (
    <div className="flex justify-center">
      <div ref={innerRef} className="relative overflow-hidden rounded-lg bg-slate/8">
        {ad.creative_video_url ? (
          // Always the player, even when only the poster resolves: fbcdn video
          // urls are flaky, and degrading to a still silently dropped play and
          // fullscreen — the two things a video ad is opened for.
          <ResearchVideo
            src={video.src}
            poster={thumb.src || undefined}
            onError={video.onError}
            className="block max-h-[46vh] w-auto max-w-full"
          />
        ) : thumb.src && !thumb.failed ? (
          <>
            {/* ⚠️ `block`, OR THE BOX IS TALLER THAN THE AD. An inline image
                leaves a few pixels of baseline descender under it, and the
                wrapper is what the fly-to-chat rect is measured from. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumb.src}
              alt={`${ad.page_name || "Brand"} ad creative`}
              onError={thumb.onError}
              className="block max-h-[46vh] w-auto max-w-full object-contain"
            />
            {full.src && !full.failed && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={full.src}
                alt=""
                aria-hidden
                onError={full.onError}
                className="absolute inset-0 h-full w-full object-contain"
              />
            )}
          </>
        ) : (
          <div className="w-40">
            <BrandLogo pageId={ad.page_id} pageName={ad.page_name} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * One competitor ad, in full: the creative at its real size, the copy Meta
 * publishes with it, and the context around it.
 *
 * ⚠️ COPYING IS AN EXPLICIT CLICK IN HERE, NOT THE CARD'S CLICK. A card click used
 * to fire the whole copy flow — it rewrote the composer, attached the creative and
 * opened the product picker — so the only way to READ an ad was to commit to
 * remaking it, and the wall had no way to look at anything. The click now opens
 * this; the button below is the commitment.
 *
 * ⚠️ THE CREATIVE IS NOT LETTERBOXED. It used to sit in a fixed half-height box
 * with object-contain, which drew a 9:16 story as a tall sliver between two grey
 * fields. It is capped in height and otherwise left at its own shape, which is
 * the same promise the masonry wall makes.
 *
 * @param {function} onCopy — called with the creative's rect, so the fly-to-chat
 *   animation starts from the picture the owner is actually looking at. Cosmetic:
 *   see AdFlightOverlay, nothing about the copy depends on it.
 */
export default function CompetitorAdModal({
  ad, isOpen, onClose, saved, saving = false, onToggleSave, onCopy,
}) {
  // Hooks before the early return: an ad can be null between closing the modal
  // and the state settling. The media hooks live in <Creative>, which only ever
  // renders with an ad in hand.
  const mediaRef = useRef(null);

  if (!ad) return null;

  const primary = ad.ad_creative_bodies?.[0];
  const headline = ad.ad_creative_link_titles?.[0];
  const description = ad.ad_creative_link_descriptions?.[0];
  const platforms = ad.publisher_platforms || [];
  const hasCopy = !!(primary || headline || description);
  const hasFacts = !!(platforms.length || ad.cta_text || ad.link_domain || ad.variations > 1);
  // The copy flow needs a still to send. Some ads carry only a video whose poster
  // frame never resolved, and an ask about an image that is not there is worse
  // than no button at all.
  const canCopy = !!ad.creative_image_url;

  const copy = () => onCopy?.(mediaRef.current?.getBoundingClientRect() || null);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={ad.page_name || "Unknown brand"}
      titleAccessory={<StatusLine ad={ad} />}
      showCloseButton
      maxWidth="max-w-2xl"
      heightClass="h-[85vh]"
      footer={(
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleSave}
              disabled={saving}
              aria-busy={saving || undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate/15 px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-slate/5 active:bg-slate/10 disabled:hover:bg-transparent"
            >
              {/* A real wait, not a toggle: the bytes are pulled from Meta's CDN,
                  copied into our bucket and mirrored into My creatives. */}
              {saving
                ? <><div className="h-4 w-4 animate-spin rounded-full border border-silver border-t-plum" /> Saving</>
                : saved
                  ? <><BookmarkSolidIcon className="h-4 w-4" /> Saved</>
                  : <><BookmarkIcon className="h-4 w-4" /> Save</>}
            </button>
            {ad.ad_snapshot_url && (
              <a
                href={ad.ad_snapshot_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm text-slate transition-colors hover:text-ink"
              >
                Open on Meta
                <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {/* ⚠️ THE ONE COMMITTING ACTION ON THIS SCREEN, so it is the one filled
              button. Everything else here reads or files the ad; this is what
              hands it to Blot. */}
          <div className="flex shrink-0 items-center gap-3">
            {/* ⚠️ THE REASON IS ON SCREEN, NOT IN A TOOLTIP. A disabled button
                does not reliably fire the hover that would show one, so a title
                attribute here is an explanation nobody can reach. */}
            {!canCopy && <span className="text-xs text-slate">No still image to copy</span>}
            <Button onClick={copy} disabled={!canCopy}>Copy this ad</Button>
          </div>
        </div>
      )}
    >
      <div className="flex flex-col gap-5">
        {/* The creative at its own shape, capped so a 9:16 story does not push
            everything else below the fold. */}
        <Creative ad={ad} innerRef={mediaRef} />

        {/* Where it runs, what it asks for, where it sends people. Meta publishes
            no spend, impressions or click-through, so nothing here is a result —
            it is what the advertiser chose.

            ⚠️ SKIPPED ENTIRELY WHEN THE SNAPSHOT CARRIES NONE OF IT, or the row
            is a gap between the creative and the copy that reads as something
            that failed to render. */}
        {hasFacts && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate">
            <PlatformLinks ad={ad} platforms={platforms} className="gap-2" />
            {ad.cta_text && (
              <span className="rounded border border-slate/15 px-2 py-0.5">{ad.cta_text}</span>
            )}
            {ad.link_domain && <span>Sends to {ad.link_domain}</span>}
            {/* A public proxy for how hard they are pushing this angle — it is the
                only investment signal Meta gives away. */}
            {ad.variations > 1 && <span>{ad.variations} versions running</span>}
          </div>
        )}

        <div className="flex flex-col gap-4 border-t border-silver/30 pt-4">
          {hasCopy ? (
            <>
              <CopyField label="Primary text" text={primary} className="text-sm text-ink" />
              <CopyField label="Headline" text={headline} className="text-sm font-semibold text-ink" />
              <CopyField label="Description" text={description} className="text-sm text-slate" />
            </>
          ) : (
            /* ⚠️ SAY WHOSE GAP IT IS. A blank space under the creative reads as
               the panel failing to load something, when the real answer is that
               Meta's snapshot for this ad carries no text. */
            <p className="text-sm text-slate">
              Meta publishes no text for this one. Open it on Meta to see the ad as it runs.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
