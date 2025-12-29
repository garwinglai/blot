import { getPublishedBlogs } from "@/services/notion";
import BlogCard from "./BlogCard";
import BlogEmptyState from "./BlogEmptyState";

export default async function BlogListPage() {
  const blogs = await getPublishedBlogs();

  return (
    <div className="max-w-4xl mx-auto px-6 py-12">
      <header className="mb-12">
        <h1 className="text-4xl font-bold text-ink">Blog</h1>
        <p className="mt-3 text-lg text-slate">
          Insights, updates, and thoughts from the Blot team.
        </p>
      </header>

      {blogs.length === 0 ? (
        <BlogEmptyState />
      ) : (
        <div className="flex flex-col gap-6">
          {blogs.map((blog) => (
            <BlogCard key={blog.id} blog={blog} />
          ))}
        </div>
      )}
    </div>
  );
}
