"use client";

import UserMessageImage from "./UserMessageImage";

/**
 * The images an owner attached, shown above their own message.
 *
 * ⚠️ THEY SIT OUTSIDE THE BUBBLE, DELIBERATELY. The bubble is what the owner
 * said; a picture they attached is not speech, and boxing it in the same card
 * made a 44px crop look like a bullet point in a sentence. On its own the
 * picture can be the size it needs to be.
 *
 * ⚠️ THE NUMBERS ARE A CONTRACT WITH THE MODEL, NOT DECORATION. Every attached
 * image reaches Blot as "image N" (annotateMessageWithImages), numbered by the
 * order it sits in `metadata.image_urls` — which is the order the owner picked
 * them in. These badges are the only thing that lets someone say "make image 2
 * warmer" and mean the same image Blot does. Render in array order, or the two
 * are counting different things.
 *
 * ⚠️ NUMBERS APPEAR ONLY FROM TWO IMAGES UP. With one attachment there is
 * nothing to tell apart, and a "1" on a lone picture is a label explaining
 * itself.
 */
export default function UserMessageImages({ imageUrls = [] }) {
  const urls = (Array.isArray(imageUrls) ? imageUrls : []).filter(Boolean);
  if (urls.length === 0) return null;
  const numbered = urls.length > 1;

  return (
    <div className="flex flex-wrap items-start justify-end gap-1.5">
      {urls.map((url, i) => (
        <UserMessageImage
          key={`${url}-${i}`}
          url={url}
          label={numbered ? `attached image ${i + 1}` : "the attached image"}
          badge={numbered ? i + 1 : null}
        />
      ))}
    </div>
  );
}
