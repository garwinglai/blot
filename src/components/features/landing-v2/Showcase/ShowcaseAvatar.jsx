import Image from "next/image";

// Who is speaking, in 24px.
//
// ⚠️ THE REAL CHAT HAS NO AVATARS. A user message is a bare coal bubble and
// Blot's reply is bare prose (ChatMessage.jsx), so putting marks in this gutter
// is a knowing divergence from the product. It buys something the product does
// not need and this page does: in the app you lived the ask, so you never have
// to be told who said what. Here a reader scans a transcript cold, and an
// unmarked paragraph under a dark bubble does not read as "the AI answered" —
// it reads as more of the same person talking.
//
// The divergence is held to the GUTTER. Bubble shape, colour and the tail's
// corner all still match the product exactly, so what a visitor learns about
// what Blot looks like stays true.
export function BlotAvatar() {
  return (
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
      <Image
        src="/logo/primary.svg"
        alt=""
        width={14}
        height={14}
        unoptimized
        className="h-3.5 w-3.5"
      />
    </span>
  );
}

// A face.
//
// ⚠️ THESE PEOPLE DO NOT EXIST. Four generated headshots
// (scripts/gen-showcase-assets.mjs), deliberately varied in age, gender and
// background, because four operators in a row is the community signal and four
// versions of the same person is not one.
//
// ⚠️ WHAT IS STILL NOT CLAIMED: no names, no company logos, no quoted praise.
// The line beside the face says a ROLE and a KIND OF BUSINESS, both of which are
// true of Blot's users, and neither of which asserts a particular customer. A
// face plus a name plus a testimonial would be a different thing entirely, and
// this stops short of it on purpose.
//
// It replaced four drawn category marks — a drop, a cup, spectacles, an arch —
// which were honest but read as iconography rather than as people, and the point
// of this row is that people use this.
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
