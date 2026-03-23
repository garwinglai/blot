import { use } from "react";
import { redirect } from "next/navigation";

export default function CampaignDetailRoute({ params }) {
  const { id } = use(params);
  redirect(`/home?panel=campaigns&cid=${id}`);
}
