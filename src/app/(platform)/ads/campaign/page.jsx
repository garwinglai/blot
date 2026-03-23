import { redirect } from "next/navigation";

export default function CampaignsRoute() {
  redirect("/home?panel=campaigns");
}
