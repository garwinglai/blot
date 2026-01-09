"use client";

import { useState, useEffect, useMemo } from "react";
import { Modal } from "@/components/ui";
import { GOOGLE_FONTS } from "./fontData";
import FontSearch from "./FontSearch";
import FontGrid from "./FontGrid";

export default function FontPickerModal({ isOpen, onClose, onSelect, selectedFonts = [] }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  // Filter fonts based on search and category
  const filteredFonts = useMemo(() => {
    return GOOGLE_FONTS.filter((font) => {
      const matchesSearch = font.name.toLowerCase().includes(search.toLowerCase());
      const matchesCategory = category === "all" || font.category === category;
      const notAlreadySelected = !selectedFonts.includes(font.name);
      return matchesSearch && matchesCategory && notAlreadySelected;
    });
  }, [search, category, selectedFonts]);

  // Reset search when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setCategory("all");
    }
  }, [isOpen]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Pick a font">
      <FontSearch
        search={search}
        onSearchChange={setSearch}
        category={category}
        onCategoryChange={setCategory}
      />
      <FontGrid fonts={filteredFonts} onSelect={onSelect} />
    </Modal>
  );
}
