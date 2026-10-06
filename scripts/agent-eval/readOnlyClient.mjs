/**
 * A Supabase client that can READ but never WRITE. Belt and braces for the replay:
 * analyzeCampaign's replay mode already skips its own writes, and this catches any
 * write it missed, so replaying a real account can never change that account.
 *
 * Writes resolve as a quiet no-op (`{ data: null, error: null }`) and are recorded in
 * `blocked`, which the harness prints. A write showing up there is a gap in replay
 * mode worth closing, not a failure of the run.
 *
 * ⚠️ It only guards THIS client. Modules that make their own admin client (billing does)
 * are not covered, which is why the harness bills a comped meter on our own account.
 */

const WRITES = new Set(["insert", "update", "upsert", "delete"]);

function noop() {
  const chain = new Proxy(function () {}, {
    get(_, prop) {
      if (prop === "then") return (resolve) => resolve({ data: null, error: null, count: 0 });
      return () => chain;
    },
    apply: () => chain,
  });
  return chain;
}

export function readOnlyClient(client) {
  const blocked = [];
  const wrapBuilder = (builder, label) =>
    new Proxy(builder, {
      get(target, prop) {
        if (WRITES.has(prop)) {
          return () => {
            blocked.push(`${prop} ${label}`);
            return noop();
          };
        }
        const v = target[prop];
        return typeof v === "function" ? v.bind(target) : v;
      },
    });

  const proxy = new Proxy(client, {
    get(target, prop) {
      if (prop === "from") return (table) => wrapBuilder(target.from(table), table);
      if (prop === "rpc") {
        return (fn) => {
          blocked.push(`rpc ${fn}`);
          return noop();
        };
      }
      if (prop === "storage") {
        return {
          from: (bucket) =>
            new Proxy(target.storage.from(bucket), {
              get(b, p) {
                if (["upload", "update", "remove", "move", "copy"].includes(p)) {
                  return () => (blocked.push(`${p} storage/${bucket}`), noop());
                }
                const v = b[p];
                return typeof v === "function" ? v.bind(b) : v;
              },
            }),
        };
      }
      const v = target[prop];
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
  return { client: proxy, blocked };
}
