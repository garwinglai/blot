import Link from "next/link";

function formatDate(dateString) {
  if (!dateString) return null;
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function BlogCard({ blog }) {
  return (
    <Link href={`/blog/${blog.slug}`} className="group block h-full">
      <article className="flex flex-col h-full rounded-xl border border-silver/30 hover:border-slate/40 hover:bg-paper/50 transition-all duration-200 overflow-hidden">
        {/* Image at top */}
        {blog.coverImage && (
          <div className="w-full aspect-video relative overflow-hidden bg-silver/10">
            <img
              src={blog.coverImage}
              alt={blog.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Content */}
        <div className="flex-1 flex flex-col p-5">
          {/* Title */}
          <h2 className="text-lg font-semibold text-ink group-hover:text-plum transition-colors line-clamp-2">
            {blog.title}
          </h2>

          {/* Bottom row: Date left, Read time right */}
          <div className="mt-auto pt-4 flex items-center justify-between text-sm">
            {blog.publishedDate && (
              <time className="text-slate/70">{formatDate(blog.publishedDate)}</time>
            )}
            {blog.readTime && (
              <span className="text-plum font-medium">{blog.readTime} min read</span>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}
