"use client";

import { useState } from "react";
import BlogCard from "./BlogCard";
import BlogEmptyState from "./BlogEmptyState";

const CATEGORIES = ["All", "Product", "Team", "Marketing"];

export default function BlogCategoryFilter({ blogs }) {
  const [activeCategory, setActiveCategory] = useState("All");

  const filteredBlogs =
    activeCategory === "All"
      ? blogs
      : blogs.filter((blog) =>
          blog.tags?.some((tag) => tag.toLowerCase() === activeCategory.toLowerCase())
        );

  return (
    <div className="text-ink">
      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {CATEGORIES.map((category) => (
          <button
            key={category}
            onClick={() => setActiveCategory(category)}
            className={`px-4 py-2 rounded-md text-xs font-medium transition-colors ${
              activeCategory === category ? "bg-ink text-white" : " text-slate hover:bg-silver/30"
            }`}
          >
            {category}
          </button>
        ))}
      </div>
      <hr className="border-t border-silver/30 mb-8" />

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
    </div>
  );
}
