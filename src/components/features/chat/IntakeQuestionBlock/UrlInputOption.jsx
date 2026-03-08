"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { GlobeAltIcon, CheckCircleIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";

/**
 * URL input with debounced validation and OG thumbnail preview.
 * Replaces generic text input for landing page question.
 */
export default function UrlInputOption({
  index,
  value,
  onChange,
  onSubmit,
  onFocus,
  onMouseEnter,
  isFocused,
  isSelected,
  disabled,
  placeholder,
  onRegisterInput,
}) {
  const inputRef = useRef(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [preview, setPreview] = useState(null); // { title, image, favicon } | null
  const [status, setStatus] = useState("idle"); // idle | loading | valid | error
  const [errorMsg, setErrorMsg] = useState(null);
  const debounceRef = useRef(null);
  const abortRef = useRef(null);

  // Restore preview from previously selected value
  useEffect(() => {
    if (isSelected && value && status === "idle") {
      fetchPreview(value);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchPreview = useCallback(async (url) => {
    // Abort any in-flight fetch
    abortRef.current?.abort();
    if (!url || url.length < 4) { setStatus("idle"); setPreview(null); return; }
    setStatus("loading");
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch("/api/url-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (data.valid) {
        setPreview({ title: data.title, image: data.image, favicon: data.favicon, url: data.url });
        setStatus("valid");
      } else {
        setPreview(null);
        setStatus("error");
        setErrorMsg(data.error || "Invalid URL");
      }
    } catch (err) {
      if (err.name === "AbortError") return;
      setPreview(null);
      setStatus("error");
      setErrorMsg("Could not validate URL");
    }
  }, []);

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(val);
    // Immediately clear stale preview and abort in-flight fetch
    abortRef.current?.abort();
    setPreview(null);
    setStatus("idle");
    setErrorMsg(null);
    clearTimeout(debounceRef.current);
    if (val?.trim()) {
      debounceRef.current = setTimeout(() => fetchPreview(val), 600);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (value?.trim() && !disabled && status === "valid") {
      onSubmit(preview?.url || value.trim());
    }
  };

  return (
    <div
      className={`
        flex flex-col gap-2 px-3 py-2.5 rounded-lg transition-colors border
        ${isFocused ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
        ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}
      `}
      onMouseEnter={onMouseEnter}
      onClick={() => { onFocus(); inputRef.current?.focus(); }}
    >
      <div className="flex items-center gap-3">
        <span
          className={`
            w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium
            ${isSelected || inputFocused ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
          `}
        >
          {index}
        </span>
        <form onSubmit={handleSubmit} className="flex-1 min-w-0 flex items-center gap-2">
          <input
            ref={(el) => { inputRef.current = el; onRegisterInput?.(el); }}
            type="text"
            value={value || ""}
            onChange={handleChange}
            placeholder={placeholder}
            disabled={disabled}
            className="w-full bg-transparent text-[14px] text-ink placeholder:text-slate/40 outline-none"
            onFocus={() => { setInputFocused(true); onFocus(); }}
            onBlur={() => setInputFocused(false)}
          />
          {status === "loading" && (
            <div className="w-4 h-4 border-2 border-slate/30 border-t-plum rounded-full animate-spin shrink-0" />
          )}
          {status === "valid" && <CheckCircleIcon className="w-4 h-4 text-emerald-500 shrink-0" />}
          {status === "error" && <ExclamationCircleIcon className="w-4 h-4 text-red-400 shrink-0" />}
        </form>
      </div>

      {/* Preview card */}
      {status === "valid" && preview && (
        <div className="flex items-center gap-2.5 ml-9 p-2 rounded-md bg-slate/5 border border-slate/10">
          {preview.image ? (
            <img
              src={preview.image}
              alt=""
              className="w-12 h-12 rounded object-cover shrink-0"
              onError={(e) => { e.target.style.display = "none"; }}
            />
          ) : preview.favicon ? (
            <img
              src={preview.favicon}
              alt=""
              className="w-5 h-5 shrink-0"
              onError={(e) => { e.target.style.display = "none"; }}
            />
          ) : (
            <GlobeAltIcon className="w-5 h-5 text-slate/40 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            {preview.title && (
              <p className="text-[12px] font-medium text-ink truncate">{preview.title}</p>
            )}
            <p className="text-[11px] text-slate/50 truncate">{preview.url}</p>
          </div>
        </div>
      )}

      {status === "error" && errorMsg && (
        <p className="text-[11px] text-red-400 ml-9">{errorMsg}</p>
      )}
    </div>
  );
}
