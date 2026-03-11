"use client";

import { useState, useCallback } from "react";

const ASPECT_PRESETS = [
  { label: "Square (1:1)", width: 1080, height: 1080 },
  { label: "Landscape (1.91:1)", width: 1200, height: 628 },
  { label: "Portrait (4:5)", width: 1080, height: 1350 },
];

const DEFAULT_TEXT_STYLE = {
  fontSize: 32,
  fontFamily: "Inter, sans-serif",
  fontWeight: "600",
  fontStyle: "normal",
  fill: "#1a1a1a",
  align: "left",
  lineHeight: 1.2,
};

export { ASPECT_PRESETS };

export default function useCanvasEditor() {
  const [isOpen, setIsOpen] = useState(false);
  const [layers, setLayers] = useState([]);
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [toolMode, setToolMode] = useState("select");
  const [title, setTitle] = useState("");
  const [canvasSize, setCanvasSize] = useState({ width: 1080, height: 1080 });

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((v) => !v), []);

  const addImageLayer = useCallback((url, name, x = 100, y = 100, width = 400, height = 400) => {
    const id = crypto.randomUUID();
    setLayers((prev) => [
      ...prev,
      { id, type: "image", image_url: url, name, opacity: 1, layer_order: prev.length, transform: { x, y, width, height, rotation: 0, scaleX: 1, scaleY: 1 } },
    ]);
    setSelectedLayerId(id);
    return id;
  }, []);

  const addTextLayer = useCallback((x = 100, y = 100) => {
    const id = crypto.randomUUID();
    setLayers((prev) => [
      ...prev,
      { id, type: "text", content: "Double-click to edit", opacity: 1, layer_order: prev.length, transform: { x, y, width: 300, rotation: 0, scaleX: 1, scaleY: 1 }, style: { ...DEFAULT_TEXT_STYLE } },
    ]);
    setSelectedLayerId(id);
    setToolMode("select");
    return id;
  }, []);

  const updateTransform = useCallback((id, transform) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, transform: { ...l.transform, ...transform } } : l)));
  }, []);

  const updateTextContent = useCallback((id, text) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, content: text } : l)));
  }, []);

  const updateTextStyle = useCallback((id, partial) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...partial } } : l)));
  }, []);

  const removeLayer = useCallback((id) => {
    setLayers((prev) => prev.filter((l) => l.id !== id));
    setSelectedLayerId((prev) => (prev === id ? null : prev));
  }, []);

  const selectLayer = useCallback((id) => setSelectedLayerId(id), []);
  const clearSelection = useCallback(() => setSelectedLayerId(null), []);

  const clearCanvas = useCallback(() => {
    setLayers([]);
    setSelectedLayerId(null);
    setTitle("");
  }, []);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || null;

  return {
    isOpen, open, close, toggle,
    layers, selectedLayerId, selectedLayer,
    toolMode, setToolMode,
    title, setTitle,
    canvasSize, setCanvasSize,
    addImageLayer, addTextLayer,
    updateTransform, updateTextContent, updateTextStyle,
    removeLayer, selectLayer, clearSelection, clearCanvas,
  };
}
