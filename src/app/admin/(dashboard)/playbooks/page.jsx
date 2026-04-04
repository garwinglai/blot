import { getAllPlaybooks } from "@/lib/admin/playbookRegistry";
import PlaybooksDashboard from "@/components/features/admin/PlaybooksDashboard/PlaybooksDashboard";

export const metadata = { title: "Playbooks | Admin | Blot" };

export default function PlaybooksPage() {
  const playbooks = getAllPlaybooks();
  return <PlaybooksDashboard playbooks={playbooks} />;
}
