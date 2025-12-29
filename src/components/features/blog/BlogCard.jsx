import Link from "next/link";

function formatDate(dateString) {
  if (!dateString) return null;
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function BlogCard({ blog }) {
  return (
    <Link href={`/blog/${blog.slug}`} className="group block">
      <article className="flex flex-col md:flex-row gap-6 p-6 rounded-xl border border-silver/30 hover:border-slate/40 hover:bg-paper/50 transition-all duration-200">
        {blog.coverImage && (
          <div className="md:w-48 md:h-32 w-full h-48 relative flex-shrink-0 overflow-hidden rounded-lg bg-silver/10">
            <img
              src={blog.coverImage}
              alt={blog.title}
              className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
            />
          </div>
        )}
        <div className="flex-1 flex flex-col justify-center">
          <h2 className="text-xl font-semibold text-ink group-hover:text-plum transition-colors">
            {blog.title}
          </h2>
          {blog.description && (
            <p className="mt-2 text-slate line-clamp-2">{blog.description}</p>
          )}
          <div className="mt-3 flex items-center gap-3 text-sm text-slate/70">
            {blog.publishedDate && <time>{formatDate(blog.publishedDate)}</time>}
            {blog.updatedDate && blog.updatedDate !== blog.publishedDate && (
              <>
                <span className="text-silver">•</span>
                <span>Updated {formatDate(blog.updatedDate)}</span>
              </>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}
