import Image from "next/image";
import BlotMark from "../BlotMark";

// Who is speaking, in 24px.
//
// The real chat has no avatars (ChatMessage.jsx). This page adds them in the
// gutter only, because a reader scanning a transcript cold cannot otherwise tell
// Blot's reply from more of the user's text. Bubble shape and colour still match
// the product.
export function BlotAvatar() {
  return (
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
      <BlotMark alt="" className="h-3.5 w-3.5" />
    </span>
  );
}

// A face.
//
// ⚠️ These people do not exist. The headshots are generated
// (scripts/gen-showcase-assets.mjs). No names, company logos or quoted praise go
// beside them. The line next to a face states a role and a kind of business,
// never a particular customer.
export function PersonAvatar({ face, role }) {
  return (
    <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full ring-1 ring-ink/10">
      <Image
        src={`/landing/showcase/faces/${face}.webp`}
        alt={role}
        fill
        sizes="24px"
        className="object-cover"
      />
    </span>
  );
}
