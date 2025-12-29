import { BlogPostPage } from "@/components/features/blog";
import { getPublishedBlogs, getBlogBySlug } from "@/services/notion";

export const revalidate = 3600; // Revalidate every hour

// Generate static params for all published blogs
export async function generateStaticParams() {
  const blogs = await getPublishedBlogs();
  return blogs.map((blog) => ({ slug: blog.slug }));
}

// Generate metadata for SEO
export async function generateMetadata({ params }) {
  const { slug } = await params;
  const blog = await getBlogBySlug(slug);

  if (!blog) {
    return { title: "Post Not Found | Blot" };
  }

  return {
    title: `${blog.title} | Blot Blog`,
    description: blog.description,
    openGraph: {
      title: blog.title,
      description: blog.description,
      images: blog.coverImage ? [blog.coverImage] : [],
    },
  };
}

export default function BlogSlugPage({ params }) {
  return <BlogPostPage params={params} />;
}
