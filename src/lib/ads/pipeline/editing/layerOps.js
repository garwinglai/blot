/**
 * Layer Operations
 *
 * Manipulate individual layers in the ad composite.
 * Supports reordering, visibility, transforms, and opacity.
 */

import sharp from "sharp";

/**
 * Layer types in the ad
 */
export const LAYER_TYPES = {
  BACKGROUND: "background",
  ELEMENT_FAR: "element_far",
  HERO: "hero",
  HERO_SHADOW: "hero_shadow",
  ELEMENT_NEAR: "element_near",
  TEXT: "text",
  LOGO: "logo",
  CTA: "cta",
};

/**
 * Default layer order (z-index)
 */
export const DEFAULT_LAYER_ORDER = [
  LAYER_TYPES.BACKGROUND,
  LAYER_TYPES.ELEMENT_FAR,
  LAYER_TYPES.HERO_SHADOW,
  LAYER_TYPES.HERO,
  LAYER_TYPES.ELEMENT_NEAR,
  LAYER_TYPES.TEXT,
  LAYER_TYPES.CTA,
  LAYER_TYPES.LOGO,
];

/**
 * Layer state representation
 */
export function createLayerState(layers) {
  return layers.map((layer, index) => ({
    id: layer.id || `layer_${index}`,
    type: layer.type,
    name: layer.name || getDefaultLayerName(layer.type),
    visible: layer.visible !== false,
    opacity: layer.opacity ?? 1.0,
    zIndex: layer.zIndex ?? index,
    position: layer.position || { x: 0, y: 0 },
    scale: layer.scale ?? 1.0,
    rotation: layer.rotation ?? 0,
    locked: layer.locked ?? false,
    blendMode: layer.blendMode ?? "normal",
  }));
}

/**
 * Get default layer name based on type
 */
function getDefaultLayerName(type) {
  const names = {
    [LAYER_TYPES.BACKGROUND]: "Background",
    [LAYER_TYPES.ELEMENT_FAR]: "Background Element",
    [LAYER_TYPES.HERO]: "Product",
    [LAYER_TYPES.HERO_SHADOW]: "Product Shadow",
    [LAYER_TYPES.ELEMENT_NEAR]: "Foreground Element",
    [LAYER_TYPES.TEXT]: "Text",
    [LAYER_TYPES.LOGO]: "Logo",
    [LAYER_TYPES.CTA]: "Call to Action",
  };
  return names[type] || "Layer";
}

/**
 * Reorder layers
 *
 * @param {Object[]} layers - Current layer state
 * @param {string} layerId - Layer to move
 * @param {number} newIndex - New position in stack
 * @returns {Object[]} Updated layer state
 */
export function reorderLayer(layers, layerId, newIndex) {
  const currentIndex = layers.findIndex((l) => l.id === layerId);
  if (currentIndex === -1) return layers;

  const newLayers = [...layers];
  const [removed] = newLayers.splice(currentIndex, 1);
  newLayers.splice(newIndex, 0, removed);

  // Update z-indices
  return newLayers.map((layer, index) => ({
    ...layer,
    zIndex: index,
  }));
}

/**
 * Move layer up in stack
 */
export function moveLayerUp(layers, layerId) {
  const currentIndex = layers.findIndex((l) => l.id === layerId);
  if (currentIndex === -1 || currentIndex === layers.length - 1) return layers;
  return reorderLayer(layers, layerId, currentIndex + 1);
}

/**
 * Move layer down in stack
 */
export function moveLayerDown(layers, layerId) {
  const currentIndex = layers.findIndex((l) => l.id === layerId);
  if (currentIndex === -1 || currentIndex === 0) return layers;
  return reorderLayer(layers, layerId, currentIndex - 1);
}

/**
 * Toggle layer visibility
 */
export function toggleLayerVisibility(layers, layerId) {
  return layers.map((layer) =>
    layer.id === layerId
      ? { ...layer, visible: !layer.visible }
      : layer
  );
}

/**
 * Update layer opacity
 */
export function setLayerOpacity(layers, layerId, opacity) {
  const clampedOpacity = Math.max(0, Math.min(1, opacity));
  return layers.map((layer) =>
    layer.id === layerId
      ? { ...layer, opacity: clampedOpacity }
      : layer
  );
}

/**
 * Update layer position
 */
export function moveLayer(layers, layerId, position) {
  return layers.map((layer) =>
    layer.id === layerId
      ? { ...layer, position: { ...layer.position, ...position } }
      : layer
  );
}

/**
 * Update layer scale
 */
export function scaleLayer(layers, layerId, scale) {
  const clampedScale = Math.max(0.1, Math.min(3, scale));
  return layers.map((layer) =>
    layer.id === layerId
      ? { ...layer, scale: clampedScale }
      : layer
  );
}

/**
 * Update layer rotation
 */
export function rotateLayer(layers, layerId, rotation) {
  // Normalize to 0-360
  const normalizedRotation = ((rotation % 360) + 360) % 360;
  return layers.map((layer) =>
    layer.id === layerId
      ? { ...layer, rotation: normalizedRotation }
      : layer
  );
}

/**
 * Lock/unlock layer
 */
export function toggleLayerLock(layers, layerId) {
  return layers.map((layer) =>
    layer.id === layerId
      ? { ...layer, locked: !layer.locked }
      : layer
  );
}

/**
 * Apply transforms to layer buffer
 *
 * @param {Buffer} layerBuffer - Layer image buffer
 * @param {Object} transform - Transform to apply
 * @returns {Promise<Buffer>} Transformed buffer
 */
export async function applyLayerTransform(layerBuffer, transform) {
  const {
    scale = 1.0,
    rotation = 0,
    flipX = false,
    flipY = false,
  } = transform;

  let pipeline = sharp(layerBuffer);

  // Apply rotation
  if (rotation !== 0) {
    pipeline = pipeline.rotate(rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  }

  // Apply scale
  if (scale !== 1.0) {
    const metadata = await sharp(layerBuffer).metadata();
    const newWidth = Math.round(metadata.width * scale);
    const newHeight = Math.round(metadata.height * scale);
    pipeline = pipeline.resize(newWidth, newHeight, { fit: "fill" });
  }

  // Apply flips
  if (flipX) {
    pipeline = pipeline.flop();
  }
  if (flipY) {
    pipeline = pipeline.flip();
  }

  return pipeline.png().toBuffer();
}

/**
 * Composite layers with current state
 *
 * @param {Object[]} layerData - Layers with buffers
 * @param {Object[]} layerState - Layer state (visibility, opacity, etc.)
 * @param {Object} canvas - Canvas dimensions
 * @returns {Promise<Buffer>} Composited image
 */
export async function compositeLayers(layerData, layerState, canvas) {
  const { width, height } = canvas;

  // Sort by z-index
  const sortedState = [...layerState].sort((a, b) => a.zIndex - b.zIndex);

  // Filter visible layers and get their data
  const visibleLayers = sortedState
    .filter((state) => state.visible)
    .map((state) => {
      const data = layerData.find((d) => d.id === state.id);
      return { state, data };
    })
    .filter((l) => l.data?.buffer);

  // Start with transparent canvas
  let composite = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  });

  const compositeInputs = [];

  for (const { state, data } of visibleLayers) {
    let layerBuffer = data.buffer;

    // Apply transforms if needed
    if (state.scale !== 1.0 || state.rotation !== 0) {
      layerBuffer = await applyLayerTransform(layerBuffer, {
        scale: state.scale,
        rotation: state.rotation,
      });
    }

    // Apply opacity
    if (state.opacity < 1.0) {
      layerBuffer = await sharp(layerBuffer)
        .ensureAlpha()
        .modulate({ alpha: state.opacity })
        .png()
        .toBuffer();
    }

    compositeInputs.push({
      input: layerBuffer,
      top: Math.round(state.position.y),
      left: Math.round(state.position.x),
    });
  }

  // Composite all layers
  const result = await composite.composite(compositeInputs).png().toBuffer();

  return result;
}

/**
 * Duplicate a layer
 */
export function duplicateLayer(layers, layerId) {
  const layer = layers.find((l) => l.id === layerId);
  if (!layer) return layers;

  const newLayer = {
    ...layer,
    id: `${layer.id}_copy_${Date.now()}`,
    name: `${layer.name} Copy`,
    zIndex: layer.zIndex + 1,
    position: {
      x: layer.position.x + 20,
      y: layer.position.y + 20,
    },
  };

  return [...layers, newLayer].map((l, index) => ({
    ...l,
    zIndex: index,
  }));
}

/**
 * Delete a layer
 */
export function deleteLayer(layers, layerId) {
  return layers
    .filter((l) => l.id !== layerId)
    .map((l, index) => ({ ...l, zIndex: index }));
}
