import React, { useMemo } from 'react';
import { encodeCode128B } from '../utils/barcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  showText?: boolean;
  className?: string;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 42,
  showText = true,
  className = '',
}) => {
  const encoded = useMemo(() => encodeCode128B(value), [value]);

  if (!encoded) {
    return (
      <div className="text-[10px] font-mono text-slate-400 py-2 text-center">
        No valid SKU
      </div>
    );
  }

  const textHeight = showText ? 14 : 0;
  const viewHeight = height + textHeight;

  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} ${viewHeight}`}
      className={`w-full h-auto block select-none ${className}`}
      role="img"
      aria-label={`Barcode ${encoded.value}`}
      shapeRendering="crispEdges"
    >
      <rect x={0} y={0} width={encoded.totalWidth} height={viewHeight} fill="#ffffff" />
      {encoded.bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={2}
          width={bar.width}
          height={height - 4}
          fill="#0f172a"
        />
      ))}
      {showText && (
        <text
          x={encoded.totalWidth / 2}
          y={height + 10}
          textAnchor="middle"
          fill="#0f172a"
          fontSize="10"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
          fontWeight="600"
          letterSpacing="0.8"
        >
          {encoded.value}
        </text>
      )}
    </svg>
  );
};
