import { BlogListPage } from "@/components/features/blog";

export const revalidate = 3600; // Revalidate every hour

export const metadata = {
  title: "Blog | Blot",
  description: "Insights, updates, and thoughts from the Blot team.",
};

export default function BlogPage() {
  return <BlogListPage />;
}
