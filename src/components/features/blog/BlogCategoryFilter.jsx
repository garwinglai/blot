"use client";

import { useState } from "react";
import BlogCard from "./BlogCard";
import BlogEmptyState from "./BlogEmptyState";

const CATEGORIES = ["All", "Product", "Team", "Marketing"];

export default function BlogCategoryFilter({ blogs }) {
  const [activeCategory, setActiveCategory] = useState("All");

  // Debug: Log blogs and their tags
  console.log("All blogs:", blogs.map((b) => ({ title: b.title, tags: b.tags })));

  const filteredBlogs =
    activeCategory === "All"
      ? blogs
      : blogs.filter((blog) =>
          blog.tags?.some(
            (tag) => tag.toLowerCase() === activeCategory.toLowerCase()
          )
        );

  console.log("Active category:", activeCategory);
  console.log("Filtered blogs:", filteredBlogs.length);

  return (
    <>
      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 mb-8">
        {CATEGORIES.map((category) => (
          <button
            key={category}
            onClick={() => setActiveCategory(category)}
            className={`px-4 py-2 rounded-full text-xs font-medium transition-colors ${
              activeCategory === category
                ? "bg-plum text-white"
                : "bg-silver/20 text-slate hover:bg-silver/30"
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Blog Grid */}
      {filteredBlogs.length === 0 ? (
        <BlogEmptyState />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredBlogs.map((blog) => (
            <BlogCard key={blog.id} blog={blog} />
          ))}
        </div>
      )}
    </>
  );
}
