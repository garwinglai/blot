import { BlogListPage } from "@/components/features/blog";

export const revalidate = 3600; // Revalidate every hour

export const metadata = {
  title: "Blog | Blot",
  description:
    "AI marketing tips, trends, and insights to help improve your business.",
};

export default function BlogPage() {
  return <BlogListPage />;
}
