import Image from "next/image";
import { getPublishedBlogs } from "@/services/notion";
import BlogSubscribeForm from "./BlogSubscribeForm";
import BlogCategoryFilter from "./BlogCategoryFilter";

export default async function BlogListPage() {
  const blogs = await getPublishedBlogs();

  return (
    <div className="max-w-4xl mx-auto px-6 py-12">
      <header className="mb-8 flex flex-col md:flex-row md:items-center md:gap-8">
        <div className="flex-1">
          <h1 className="text-4xl font-bold text-ink">
            AI marketing tips, trends, and insights to help improve your business.
          </h1>
          <p className="mt-4 text-lg text-slate">
            Join our blog newsletter to stay up to date with AI in business.
          </p>
        </div>
        <div className="hidden md:block flex-shrink-0">
          <Image
            src="/blottie/coffee_mug_bean.png"
            alt="Blottie with coffee"
            width={120}
            height={120}
            className="object-contain"
          />
        </div>
      </header>

      <BlogSubscribeForm />

      <BlogCategoryFilter blogs={blogs} />
    </div>
  );
}
