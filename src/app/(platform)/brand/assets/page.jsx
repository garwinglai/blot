import { redirect } from "next/navigation";

export default function Assets() {
  redirect("/settings?tab=assets");
}
