import { notFound } from "next/navigation";
import { getPlaybook, getAllPlaybooks } from "@/lib/admin/playbookRegistry";
import PlaybookDetail from "@/components/features/admin/PlaybookDetail/PlaybookDetail";

export function generateStaticParams() {
  return getAllPlaybooks().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const playbook = getPlaybook(slug);
  return { title: playbook ? `${playbook.name} | Admin | Blot` : "Not Found" };
}

export default async function PlaybookDetailPage({ params }) {
  const { slug } = await params;
  const playbook = getPlaybook(slug);
  if (!playbook) notFound();
  return <PlaybookDetail playbook={playbook} />;
}
