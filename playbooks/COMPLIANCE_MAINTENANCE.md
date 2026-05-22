# Compliance Policy Maintenance

`playbooks/compliancePolicy.js` is Blot's Meta advertising compliance rulebook.
It feeds the creative vision pass (visual rules) and the copy review pass
(copy-pattern rules) so we can warn users **before** they push an ad to Meta,
not after Meta rejects it.

This document defines who keeps it accurate, how often, and against what.

---

## Cadence

| Cadence       | Owner       | What                                                                  |
| ------------- | ----------- | --------------------------------------------------------------------- |
| Quarterly     | Strategy    | Full review pass — see checklist below.                               |
| Ad-hoc        | Strategy    | Within 7 days of any Meta policy announcement that affects a vertical we serve. |
| Per-incident  | Engineering | When a real user ad gets rejected on Meta and the rule isn't in this file. |

`PLAYBOOK_META.lastReviewed` and `PLAYBOOK_META.nextReviewDue` in
`compliancePolicy.js` are the source of truth for the next deadline.

---

## Quarterly review checklist

Run through every quarter. The whole pass should take **under 90 minutes**
once the rulebook is established.

### 1. Verify every `policy_url` still resolves (10 min)

```bash
# Quick check — extracts every URL and HEADs it
node -e "
  const { COMPLIANCE_POLICIES, PLAYBOOK_META } = await import('./playbooks/compliancePolicy.js');
  const urls = [...new Set([
    ...PLAYBOOK_META.sources.map(s => s.url),
    ...COMPLIANCE_POLICIES.map(r => r.policy_url),
  ])];
  for (const url of urls) {
    const r = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    console.log(r.status, url);
  }
" 2>&1 | grep -v '^200 '
```

For any non-200:

- Find the new location of that policy on https://transparency.meta.com/policies/ad-standards/
- Update the rule's `policy_url`
- Update the rule's `last_verified` date
- If the policy was removed entirely (rare), reassess whether the rule still
  applies. If not, remove the rule.

### 2. Diff against Meta's published policies (45 min)

Walk every section of https://transparency.meta.com/policies/ad-standards/ and
look for:

- **New restricted categories.** If Meta added a vertical (e.g. a new
  cryptocurrency disclosure rule, a new health & wellness sub-category),
  add a corresponding rule or expand an existing one's
  `restricted_visuals` / `restricted_copy_patterns`.
- **Severity changes.** Sometimes Meta promotes "discouraged" content to
  "prohibited" (or vice versa). Update `severity` accordingly.
- **Removed restrictions.** If Meta deprecated a rule (the 20%-text rule
  is the canonical example), demote it to `severity: "warning"` rather
  than deleting — Meta still penalizes the pattern via reduced delivery.
- **New SAC categories.** Meta has added SAC categories before
  (cryptocurrency, then social issues / elections / politics). When a new
  one appears, extend the SAC enum at the top of `compliancePolicy.js` and
  in `INDUSTRY_TO_COMPLIANCE` defaults.

### 3. Confirm `INDUSTRY_TO_COMPLIANCE` still maps cleanly (15 min)

```bash
# Sanity check: every industry ID in industriesMeta.js is mapped
node -e "
  import('./playbooks/industriesMeta.js').then(({ INDUSTRIES }) => {
    import('./playbooks/compliancePolicy.js').then((mod) => {
      const mapped = new Set(Object.keys(mod.INDUSTRY_TO_COMPLIANCE ?? {}));
      const missing = INDUSTRIES.filter(i => !mapped.has(i.id));
      if (missing.length) {
        console.error('Missing from bridge:', missing.map(i => i.id));
        process.exit(1);
      }
      console.log('All', INDUSTRIES.length, 'industries mapped.');
    });
  });
"
```

If a new industry was added to `industriesMeta.js`, decide:

- Does it warrant any compliance slugs? (Most new industries: no.)
- Does it default to any SAC categories? (Only if Meta's targeting layer
  *requires* declaration for that vertical.)

### 4. Run the compliance helper tests (5 min)

```bash
npx vitest run playbooks/__tests__/compliancePolicy.test.js
```

Tests cover:

- Every rule has the required fields (`id`, `severity`, `policy_url`, etc.)
- Every `applies_to_sac` value is a known SAC category
- `findApplicableRules` returns expected sets for representative industries
- `INDUSTRY_TO_COMPLIANCE` covers every industriesMeta ID

### 5. Update `PLAYBOOK_META` (2 min)

```js
export const PLAYBOOK_META = {
  lastReviewed: "YYYY-MM-DD",      // today
  nextReviewDue: "YYYY-MM-DD",     // +3 months
  ...
};
```

Commit with a message like:

```
playbooks: quarterly compliance review YYYY-MM-DD

- Verified N policy_url entries (M updated)
- Added rules for <new categories>
- Promoted/demoted: <list>
```

---

## When a user ad gets rejected on Meta

Meta sends a rejection reason. If the reason is one we don't already cover:

1. Find Meta's policy page for the rejection reason.
2. Add a rule to `COMPLIANCE_POLICIES` (or extend an existing rule).
3. Add a regression test in `playbooks/__tests__/compliancePolicy.test.js`
   that asserts the new rule fires for the brand context that produced
   the rejection.
4. If the rule is in a new SAC category, extend the SAC enum + bridge.

---

## What not to do

- **Don't fabricate rules.** Every rule must have a verified `policy_url`
  and a real `policy_title` from Meta's docs.
- **Don't fabricate `restricted_visuals` patterns.** If a vision model
  can't reliably detect the pattern from a single image, leave it off.
  False positives erode user trust faster than misses.
- **Don't add `critical` severity without source backing.** Critical means
  "Meta will reject this." If you're not sure, use `warning`.
- **Don't delete rules silently.** If a rule is no longer relevant,
  remove it in a commit with the rationale (e.g. "Meta deprecated this
  restriction in [announcement]").
