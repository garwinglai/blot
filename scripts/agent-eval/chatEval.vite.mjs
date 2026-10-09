import path from "path";
import { fileURLToPath } from "url";
import base from "../vite.scripts.config.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * chatCompare.mjs runs chat turns outside a request, so "who is logged in" (withAuth, which reads
 * the session cookie) is answered by a stub: the dogfood account, through the admin client.
 */
export default {
  ...base,
  resolve: {
    alias: [{ find: /^@\/lib\/utils\/withAuth$/, replacement: path.join(here, "stubAuth.mjs") }, ...base.resolve.alias],
  },
};
