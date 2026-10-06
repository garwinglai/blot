"use client";

import { Group, Line, Circle } from "react-konva";

// One colour for what the user sees AND what the model is sent, so the mark on
// screen is exactly the mark the edit is aimed at. The group carries the
// opacity, not each line, so overlapping strokes don't darken.
export const MARK_COLOR = "#ff2d95";
const MARK_OPACITY = 0.5;

/**
 * The brush mark, drawn in the image's native px inside the stage's crop-offset
 * group. `markRef` lets the stage show or hide it per export: hidden for the
 * clean picture, shown for the marked copy.
 */
export default function BrushLayer({ strokes, live, size, cursor, scale, markRef, cursorRef }) {
  const line = (points, key) => (
    <Line key={key} points={points} stroke={MARK_COLOR} strokeWidth={size} lineCap="round" lineJoin="round" listening={false} />
  );
  return (
    <>
      <Group ref={markRef} opacity={MARK_OPACITY} listening={false}>
        {strokes.map((s, i) => line(s.points.length === 2 ? [...s.points, ...s.points] : s.points, i))}
        {live && line(live.length === 2 ? [...live, ...live] : live, "live")}
      </Group>
      {cursor && (
        <Group ref={cursorRef} listening={false}>
          <Circle x={cursor.x} y={cursor.y} radius={size / 2} stroke="rgba(0,0,0,0.45)" strokeWidth={3 / scale} />
          <Circle x={cursor.x} y={cursor.y} radius={size / 2} stroke="#fff" strokeWidth={1.5 / scale} />
        </Group>
      )}
    </>
  );
}
