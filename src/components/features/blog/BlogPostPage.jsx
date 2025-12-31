import { notFound } from "next/navigation";
import Link from "next/link";
import { getBlogBySlug } from "@/services/notion";
import { NotionRenderer } from "./NotionRenderer";

function formatDate(dateString) {
  if (!dateString) return null;
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function BlogPostPage({ params }) {
  const { slug } = await params;
  const blog = await getBlogBySlug(slug);

  if (!blog) {
    notFound();
  }

  return (
    <article className="max-w-3xl mx-auto px-6 py-12">
      {/* Back link */}
      <Link
        href="/blog"
        className="inline-flex items-center gap-2 text-sm text-slate hover:text-ink transition-colors mb-8"
      >
        <svg
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 19l-7-7 7-7"
          />
        </svg>
        <span>Back to blog</span>
      </Link>

      {/* Cover Image */}
      {blog.coverImage && (
        <div className="w-full h-64 md:h-80 relative rounded-xl overflow-hidden mb-8 bg-silver/10">
          <img
            src={blog.coverImage}
            alt={blog.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Title & Meta */}
      <header className="mb-10">
        <h1 className="text-3xl md:text-4xl font-bold text-ink leading-tight">
          {blog.title}
        </h1>

        {blog.description && (
          <p className="mt-4 text-lg text-slate">{blog.description}</p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-4 text-sm text-slate/70">
          {blog.readTime && (
            <div className="flex items-center gap-2">
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span>{blog.readTime} min read</span>
            </div>
          )}

          {blog.publishedDate && (
            <div className="flex items-center gap-2">
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
              <time>{formatDate(blog.publishedDate)}</time>
            </div>
          )}

          {blog.updatedDate && blog.updatedDate !== blog.publishedDate && (
            <div className="flex items-center gap-2">
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span>Updated {formatDate(blog.updatedDate)}</span>
            </div>
          )}
        </div>
      </header>

      {/* Content */}
      <div className="prose-blog">
        <NotionRenderer blocks={blog.content} />
      </div>
    </article>
  );
}
