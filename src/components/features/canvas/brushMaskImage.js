/**
 * The brush strokes as a mask PNG: white where painted, black elsewhere, at the
 * visible area's native size (the same picture the model is sent). The server
 * uses it to paste back only the edit that touches the mark. Browser only.
 */
export function brushMaskImage(strokes, view, size) {
  if (!strokes?.length || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(view.width);
  canvas.height = Math.round(view.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#fff";
  ctx.fillStyle = "#fff";
  ctx.lineWidth = size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const { points } of strokes) {
    const x0 = points[0] - view.x;
    const y0 = points[1] - view.y;
    if (points.length === 2) {
      ctx.beginPath();
      ctx.arc(x0, y0, size / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    for (let i = 2; i + 1 < points.length; i += 2) ctx.lineTo(points[i] - view.x, points[i + 1] - view.y);
    ctx.stroke();
  }
  return canvas.toDataURL("image/png");
}
