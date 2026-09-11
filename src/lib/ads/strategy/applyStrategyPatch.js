/**
 * Writing a field, and the staleness cascade that follows it. Pure.
 *
 * The cascade is the reason this document exists. Everything else here is bookkeeping.
 */

import {
  STATUS, INVALIDATES, emptyStrategy, emptyField, isFieldName,
} from "./strategyShape";

/**
 * Value equality, good enough to answer "did this actually change?".
 *
 * ⚠️ IT HAS TO BE ASKED. Without it, an owner re-confirming the same offer would mark
 * break-even stale, the next turn would tell them their economics moved, and they would
 * correctly conclude the thing is not paying attention. Re-stating a decision is not
 * changing it.
 *
 * Key order matters to JSON.stringify, so this sorts before comparing — the same field
 * gets written by different call sites with different literal orders, and a false
 * "changed" is exactly the noise this guards against.
 */
function sameValue(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (typeof a !== "object" || typeof b !== "object") return false;
  const norm = (v) => JSON.stringify(v, (_k, val) => (
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.keys(val).sort().reduce((o, k) => { o[k] = val[k]; return o; }, {})
      : val
  ));
  return norm(a) === norm(b);
}

/**
 * Mark everything downstream of `name` as needing another look.
 *
 * ⚠️ ONLY SETTLED FIELDS GO STALE. An unset field has nothing to invalidate, and a
 * proposed one is already waiting on the owner — moving it to stale would say "confirm
 * this again" about something they were never asked about the first time.
 *
 * ⚠️ ONE HOP, NOT TRANSITIVE, AND THAT IS A CHOICE. objective invalidates economics,
 * and economics invalidates nothing, so depth never actually exceeds one today. Making
 * it recursive would buy nothing real and would let a future edge quietly mark the
 * entire document stale from a single small change, which reads to the owner as the
 * system panicking. If a second hop is ever genuinely needed, add the direct edge.
 */
function cascadeStale(fields, name, nowIso, only = null, detail = null) {
  const graph = INVALIDATES[name];
  if (!graph || !graph.length) return fields;

  /**
   * ⚠️ A WRITER MAY NARROW THE EDGE, NEVER WIDEN IT. The graph says an offer
   * invalidates the economics, and that is right for a discount. It is wrong for a lead
   * magnet on a non-purchase step, which costs no margin and moves no number — telling
   * the owner their break-even changed when it did not is the same false alarm
   * `sameValue` exists to prevent, one level up.
   *
   * So a caller that has DONE the arithmetic can say which edges really fired. It is
   * intersected with the graph rather than trusted, because narrowing is a claim the
   * writer can substantiate and widening would let any caller mark arbitrary fields
   * stale from a field that has nothing to do with them.
   */
  const downstream = Array.isArray(only) ? graph.filter((d) => only.includes(d)) : graph;
  if (!downstream.length) return fields;
  const next = { ...fields };
  for (const dep of downstream) {
    const cur = next[dep];
    if (cur?.status !== STATUS.SETTLED) continue;
    /**
     * ⚠️ THE NUMBERS RIDE WITH THE FLAG, BECAUSE A TOOL RESULT DIES AT TURN END.
     * toMessages drops tool results, so the before-and-after the writing tool computed
     * is gone by the next turn — which is exactly when a block has to render "your
     * break-even moved from X to Y". Storing it here is what makes the renderer pure
     * and stops a later turn re-deriving (or worse, inventing) the pair.
     */
    next[dep] = {
      ...cur,
      status: STATUS.STALE,
      stale_since: nowIso,
      stale_because: name,
      stale_detail: detail || null,
    };
  }
  return next;
}

/**
 * Write one field onto the document and cascade.
 *
 * Returns a NEW document; never mutates. A null/mismatched document is rebuilt for the
 * product being written, so the first write of a conversation does not need a separate
 * "create" call — there is exactly one way to write a field and it always works.
 *
 * @param {Object|null} doc       existing document, or null
 * @param {Object} patch
 * @param {string} patch.name     a FIELDS key
 * @param {*} patch.value         the decided value (null is legitimate — see `offer`)
 * @param {string} patch.status   STATUS.*, defaults to SETTLED
 * @param {string} patch.source   SOURCE.*
 * @param {string} [patch.ownerSaid] verbatim quote, when a person moved this
 * @param {string} patch.productId
 * @param {string} patch.nowIso
 */
export function applyStrategyPatch(doc, {
  name, value, status = STATUS.SETTLED, source = null,
  ownerSaid = null, productId = null, nowIso = null, invalidates = null, staleDetail = null,
} = {}) {
  if (!isFieldName(name)) return doc;
  const at = nowIso || new Date().toISOString();

  // A document for a different product is not this campaign's document. Start fresh
  // rather than writing one product's decision onto another's record.
  const base = (doc && doc.product_id === productId && doc.fields)
    ? doc
    : emptyStrategy({ productId, nowIso: at });

  const prev = base.fields[name] || emptyField();
  const changed = !sameValue(prev.value, value);

  let fields = {
    ...base.fields,
    [name]: {
      ...emptyField(),
      value,
      status,
      source,
      at,
      owner_said: ownerSaid ? String(ownerSaid).slice(0, 500) : null,
      // Cleared on every write: a field being re-decided is no longer stale, whatever
      // it was before.
      stale_since: null,
      stale_because: null,
      stale_detail: null,
    },
  };

  // Only a real change invalidates, and only a value someone committed to. A PROPOSED
  // value is Blot thinking out loud — letting it mark settled fields stale would have
  // every suggestion knock the owner's own decisions over.
  if (changed && status === STATUS.SETTLED) {
    fields = cascadeStale(fields, name, at, invalidates, staleDetail);
  }

  return { ...base, fields, updated_at: at };
}

/**
 * Re-settle a stale field without changing its value — the owner looked again and said
 * it still stands. Separate from a normal write because the value is unchanged, so the
 * ordinary path would cascade nothing and simply overwrite the status, losing the fact
 * that this was a re-confirmation rather than an original decision.
 */
export function reaffirmField(doc, { name, source, ownerSaid = null, nowIso = null } = {}) {
  if (!isFieldName(name)) return doc;
  const cur = doc?.fields?.[name];
  if (!cur) return doc;
  const at = nowIso || new Date().toISOString();
  return {
    ...doc,
    updated_at: at,
    fields: {
      ...doc.fields,
      [name]: {
        ...cur,
        status: STATUS.SETTLED,
        source: source || cur.source,
        owner_said: ownerSaid ? String(ownerSaid).slice(0, 500) : cur.owner_said,
        reaffirmed_at: at,
        stale_since: null,
        stale_because: null,
        stale_detail: null,
      },
    },
  };
}
