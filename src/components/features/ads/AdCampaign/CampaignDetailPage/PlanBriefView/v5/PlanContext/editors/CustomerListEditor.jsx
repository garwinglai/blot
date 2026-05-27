"use client";

import { useEffect, useState } from "react";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { SelectDropdown } from "@/components/ui/SelectDropdown";
import PlanFieldModal from "../PlanFieldModal";

// Customer-list swap modal. Swapping triggers the dedicated /customer-list
// endpoint which updates ad-set targeting and the conversation's
// working_draft.user_inputs.customer_list_choice in one server round-trip.
export default function CustomerListEditor({ isOpen, onClose, currentListId, onSave }) {
  const { lists, loading } = useCustomerLists(true);
  const [draft, setDraft] = useState(currentListId || "");
  useEffect(() => { if (isOpen) setDraft(currentListId || ""); }, [isOpen, currentListId]);

  const options = lists.map((l) => ({ key: l.id, label: matchLabel(l) }));
  const changed = draft && draft !== currentListId;

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Customer list"
      description="Which uploaded customer list this campaign uses for retargeting and lookalike seeding."
      onSave={() => onSave(draft)}
      canSave={!!changed}
    >
      {loading && lists.length === 0 ? (
        <p className="text-[13px] text-slate">Loading your lists…</p>
      ) : lists.length === 0 ? (
        <p className="text-[13px] text-slate">No customer lists yet. Upload one in Brand Kit → Customer Lists.</p>
      ) : (
        <label className="block">
          <span className="block text-[12px] text-slate mb-1.5">List</span>
          <SelectDropdown value={draft} onChange={setDraft} options={options} size="md" className="w-full" />
        </label>
      )}
    </PlanFieldModal>
  );
}

function matchLabel(list) {
  if (list.meta_match_count == null) return list.name;
  const suffix = list.meta_match_count_is_floor ? "+" : "";
  return `${list.name} · ${list.meta_match_count.toLocaleString()}${suffix} matched`;
}

export function formatCustomerList(list) {
  if (!list) return "—";
  if (list.meta_match_count == null) return list.name || "—";
  const suffix = list.meta_match_count_is_floor ? "+" : "";
  return `${list.name} · ${list.meta_match_count.toLocaleString()}${suffix} matched`;
}
