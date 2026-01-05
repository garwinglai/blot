"use client";

import { useState } from "react";
import { SelectableChip, Divider } from "@/components/ui";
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
          <SelectableChip
            key={category}
            label={category}
            selected={activeCategory === category}
            onClick={() => setActiveCategory(category)}
          />
        ))}
      </div>
      <Divider label="" className="mb-8 mt-0" />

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
