/**
 * The first creative question, assembled in code: do they already have ads to run?
 *
 * Owner call 2026-09-29. Attaching them is the answer (typed with #, or dropped in), and Blot
 * reads each one itself for what it is testing. The tab hands every picture to Blot. Pure.
 */
import { GENERATE_ALL_TEXT } from "../images/imagesRecord";
import { sayTab } from "./stepWayOut";
import { join } from "./docFormat";

export function renderOwnAdsDocument() {
  return join(
    "**Do you have any ad images you want to run?**",
    "If you do, drop them in chat or type # to reference them. If you want me to generate them, tap the button below.",
    sayTab(GENERATE_ALL_TEXT),
  );
}
