import { config } from "dotenv";
config({ path: ".env.local" });
import { clients } from "../campaign-scenarios/liveSession.mjs";
const { admin } = clients(process.env);
for (const email of ["garwing@blot.dev"]) {
  const { data: u } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const user = u.users.find((x) => x.email === email);
  if (!user) { console.log(email, "NOT FOUND"); continue; }
  const { data, error } = await admin.from("assets").select("id, file_name, storage_path, source_url").eq("user_id", user.id).limit(60);
  console.log(email, user.id, error?.message || "");
  for (const a of data || []) console.log("  ", a.id, "|", a.file_name, "|", (a.source_url || "").slice(0, 60));
}
