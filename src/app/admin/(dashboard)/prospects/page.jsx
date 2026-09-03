import { listProspects, countProspects } from "@/lib/admin/prospects/prospectStore";
import { listLists } from "@/lib/admin/prospects/listStore";
import { SETUP_REQUIRED } from "@/lib/admin/prospects/setupError";
import ProspectsDashboard from "@/components/features/admin/ProspectsDashboard";
import ProspectsSetup from "@/components/features/admin/ProspectsDashboard/ProspectsSetup";

export const metadata = { title: "Prospects | Admin | Blot" };
export const dynamic = "force-dynamic";

const MIGRATION = "supabase/migrations/20260902_prospect_lists_and_contact.sql";

export default async function ProspectsPage({ searchParams }) {
  const { list } = await searchParams;

  try {
    const lists = await listLists();
    // ?list= wins, but a stale or deleted id must not blank the page — fall back
    // to the newest list rather than rendering an empty table for a dead url.
    const activeId = lists.some((l) => l.id === list) ? list : lists[0]?.id || null;
    const [rows, counts] = await Promise.all([listProspects(activeId), countProspects(activeId)]);

    return (
      <ProspectsDashboard
        rows={rows}
        lists={lists}
        activeId={activeId}
        total={counts.total}
        withInstagram={counts.withInstagram}
        contacted={counts.contacted}
        needsSocials={counts.needsSocials}
      />
    );
  } catch (err) {
    // A missing table is a setup step, not a crash. Anything else is a real bug
    // and must keep throwing so it reaches the error boundary and the logs.
    if (err?.code !== SETUP_REQUIRED) throw err;
    return <ProspectsSetup file={MIGRATION} />;
  }
}
