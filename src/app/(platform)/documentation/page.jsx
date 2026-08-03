import { redirect } from "next/navigation";

// Docs is now a panel on the single home surface — there is no standalone docs
// page. This route is a thin entry point so old bookmarks and any external
// links still work: it forwards them into /home with the docs panel open,
// preserving the guide they were pointed at (?tab=meta).
export default async function Documentation({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const tab = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;

  const params = new URLSearchParams();
  params.set("panel", "docs");
  if (tab) params.set("tab", tab);

  redirect(`/home?${params.toString()}`);
}
