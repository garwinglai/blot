import Link from "next/link";

function formatDate(dateString) {
  if (!dateString) return null;
  // Parse as local date to avoid timezone shift (Notion dates are date-only)
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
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
          <div className="w-full aspect-[2.35/1] relative overflow-hidden bg-silver/10">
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

          {/* Author */}
          {blog.writtenBy && (
            <div className="mt-2 flex items-center gap-2">
              {blog.writtenByAvatar && (
                <img
                  src={blog.writtenByAvatar}
                  alt={blog.writtenBy}
                  className="w-5 h-5 rounded-full object-cover"
                />
              )}
              <p className="text-sm text-slate">
                {blog.writtenBy}{blog.position && `, ${blog.position}`}
              </p>
            </div>
          )}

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
