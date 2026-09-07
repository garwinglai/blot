import {
  renderOgImage,
  OG_SIZE,
  OG_CONTENT_TYPE,
} from "@/lib/og/renderOgImage";

export const runtime = "nodejs";
export const alt =
  "Blot, an AI agent to automate Meta ads, asked in chat to create a Meta campaign and answering that it will analyze the business first";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  return renderOgImage();
}
