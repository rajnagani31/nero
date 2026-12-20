import React from "react";

interface BarHoverCursorProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  barWidth?: number;
}

export const BarHoverCursor: React.FC<BarHoverCursorProps> = ({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  barWidth = 10,
}) => {
  const effectiveWidth = width > 0 ? Math.min(width, barWidth) : barWidth;
  const centeredX = x + (width - effectiveWidth) / 2;

  return (
    <rect
      x={centeredX}
      y={y}
      width={effectiveWidth}
      height={Math.max(0, height)}
      fill="rgba(255, 255, 255, 0.08)"
      stroke="none"
    />
  );
};
