"use client";

import { useState, useRef, useEffect } from "react";
import { FunnelIcon, ChevronUpIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import ColumnDropdown from "./ColumnDropdown";

export default function ColumnHeader({ column, sortConfig, filterValue, onSort, onFilter, onClearFilter, options }) {
  const [isOpen, setIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState(filterValue || "");
  const dropdownRef = useRef(null);

  const isActive = sortConfig.column === column.id || filterValue;
  const isSorted = sortConfig.column === column.id;

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Sync input with filter value
  useEffect(() => {
    setInputValue(filterValue || "");
  }, [filterValue]);

  const handleApplyFilter = () => {
    onFilter(column.id, inputValue);
    setIsOpen(false);
  };

  const handleClear = () => {
    setInputValue("");
    onClearFilter(column.id);
    setIsOpen(false);
  };

  return (
    <th className={`p-3 text-xs font-medium border-r border-slate/10 last:border-r-0 ${column.align === "right" ? "text-right" : "text-left"}`}>
      <div className={`inline-flex items-center gap-1.5 ${column.align === "right" ? "justify-end" : ""}`}>
        <span className={isActive ? "text-plum font-semibold" : "text-slate"}>{column.label}</span>
        
        {(column.sortable || column.filterable) && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setIsOpen(!isOpen)}
              className={`p-0.5 rounded hover:bg-slate/10 transition-colors ${isActive ? "text-plum" : "text-slate/50 hover:text-slate"}`}
            >
              {isSorted ? (
                sortConfig.direction === "asc" ? <ChevronUpIcon className="w-3.5 h-3.5" /> : <ChevronDownIcon className="w-3.5 h-3.5" />
              ) : (
                <FunnelIcon className="w-3.5 h-3.5" />
              )}
            </button>

            {isOpen && (
              <ColumnDropdown
                column={column}
                isSorted={isSorted}
                sortDirection={sortConfig.direction}
                options={options}
                inputValue={inputValue}
                setInputValue={setInputValue}
                onSort={(dir) => { onSort(column.id, dir); setIsOpen(false); }}
                onApplyFilter={handleApplyFilter}
                onClear={handleClear}
                filterValue={filterValue}
              />
            )}
          </div>
        )}
      </div>
    </th>
  );
}
