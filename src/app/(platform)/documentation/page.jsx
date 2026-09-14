import { redirect } from "next/navigation";

// Guides is switched off. Old bookmarks (?panel=docs&tab=meta) land on /home
// instead of a dead param. To turn Guides back on, restore the forward here
// and re-add "docs" to VALID_PANELS in WorkspaceContext.
export default async function Documentation() {
  redirect("/home");
}
