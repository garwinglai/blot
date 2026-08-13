import { redirect } from "next/navigation";

// Guides is switched off for now. This route used to forward old bookmarks into
// /home with the docs panel open (?panel=docs&tab=meta); it drops them on /home
// instead, so a stale link lands somewhere real rather than on a dead param.
// To turn Guides back on, restore the forward here and re-add "docs" to
// VALID_PANELS in WorkspaceContext.
export default async function Documentation() {
  redirect("/home");
}
