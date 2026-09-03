"use client";

import { useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import ProspectRow from "./ProspectRow";
import SweepControls from "./SweepControls";
import SortableHeader from "./SortableHeader";
import ListPicker from "./ListPicker";
import { useSweep } from "./useSweep";
import { useContacts } from "./useContacts";
import { sortProspects, defaultDir } from "./sortProspects";
import { filterProspects, isFiltered, EMPTY_FILTERS } from "./filterProspects";

/**
 * Advertisers found in the Meta Ad Library, for outreach.
 *
 * ⚠️ ORDERED BY PAGE LIKES BY DEFAULT, WHICH IS A SIZE SIGNAL AND NOT AN
 * ADVERTISING ONE. The column you'd actually want is how many ads they run, and
 * that costs a call per business (the free count from the sweep is off by
 * 15-370x, so it is not a cheap stand-in). Page likes is the honest free proxy.
 */
export default function ProspectsDashboard({
  rows: serverRows, lists, activeId, total, withInstagram, contacted, needsSocials,
}) {
  const router = useRouter();
  const [sort, setSort] = useState({ key: null, dir: "desc" });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => router.refresh(), [router]);
  const sweep = useSweep(refresh);
  const { rows, toggle, pending, error: contactError } = useContacts(serverRows);

  // Sorting and filtering run in the browser: 1,000 rows sort instantly, and a
  // round trip per header click would make the table feel broken.
  const visible = useMemo(
    () => sortProspects(filterProspects(rows, filters), sort.key, sort.dir),
    [rows, filters, sort],
  );

  const onSort = (key) =>
    setSort((s) => (s.key === key
      ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
      : { key, dir: defaultDir(key) }));

  const go = (id) => router.push(`/admin/prospects?list=${id}`);

  const mutateList = async (url, init, then) => {
    setBusy(true);
    try {
      const res = await fetch(url, init);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await then?.(json);
    } finally { setBusy(false); }
  };

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl text-ink mb-1">Prospects</h1>
      <p className="text-sm text-slate mb-4">
        Businesses currently running Meta ads. Tick a channel when you reach out.
      </p>

      <ListPicker
        lists={lists}
        activeId={activeId}
        busy={busy || Boolean(sweep.running)}
        onSelect={go}
        onCreate={(name) => mutateList("/api/admin/prospects/lists", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        }, (j) => go(j.list.id))}
        onDelete={(id) => mutateList(
          `/api/admin/prospects/lists?listId=${encodeURIComponent(id)}`,
          { method: "DELETE" },
          // Land on whatever list remains, rather than a dead ?list= id.
          () => go(lists.find((l) => l.id !== id)?.id || ""),
        )}
      />

      <SweepControls
        total={total}
        withInstagram={withInstagram}
        contacted={contacted}
        running={sweep.running}
        status={sweep.status}
        error={sweep.error || contactError}
        disabled={!activeId}
        needsSocials={needsSocials}
        onSweep={(t) => sweep.runSweep(activeId, t)}
        onSocials={(n) => sweep.runSocials(activeId, n)}
        onInstagram={(n) => sweep.runInstagram(activeId, n)}
        onStop={sweep.stop}
      />

      {isFiltered(filters) && (
        <p className="text-sm text-slate mb-2">
          Showing {visible.length.toLocaleString()} of {rows.length.toLocaleString()}.{" "}
          <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="text-plum hover:underline">
            Clear filters
          </button>
        </p>
      )}

      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate/20 px-4 py-8 text-center text-sm text-slate">
          {!activeId ? "Create a list to start." : total === 0
            ? "No businesses in this list yet. Run a sweep to find them."
            : "No business matches these filters."}
        </div>
      ) : (
        <table className="w-full text-sm">
          <SortableHeader
            sortKey={sort.key}
            sortDir={sort.dir}
            onSort={onSort}
            filters={filters}
            onFilter={setFilters}
          />
          <tbody>
            {visible.map((r, i) => (
              <ProspectRow
                key={r.page_id}
                row={r}
                index={i + 1}
                onToggle={toggle}
                pending={pending.has(r.page_id)}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
