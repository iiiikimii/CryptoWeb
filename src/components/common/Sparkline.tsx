/**
 * Grafik mini (SVG Sparkline) mulus dengan gradasi halus untuk menampilkan
 * tren pergerakan setiap koin pada Kartu Favorit, Saran Buy Hari Ini, Pencarian, dan Tabel Semua Koin.
 */

import React, { useId } from 'react';

interface SparklineProps {
  data?: number[];
  isPositive: boolean;
  width?: number;
  height?: number;
  className?: string;
}

export const Sparkline: React.FC<SparklineProps> = ({
  data,
  isPositive,
  width = 108,
  height = 34,
  className = '',
}) => {
  const gradId = useId().replace(/:/g, '');
  const points = data && data.length >= 2 ? data : [1, 1];

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min;
  const padX = 2;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / (points.length - 1)) * innerW;
    const normalized = span > 0 ? (val - min) / span : 0.5;
    const y = padY + (1 - normalized) * innerH;
    return { x, y };
  });

  // Buat kurva Bezier halus antar titik
  let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    linePath += ` C ${midX} ${prev.y.toFixed(1)}, ${midX} ${curr.y.toFixed(1)}, ${curr.x.toFixed(
      1
    )} ${curr.y.toFixed(1)}`;
  }

  const last = coords[coords.length - 1];
  const first = coords[0];
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;

  const strokeColor = isPositive ? '#10B981' : '#F43F5E';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={`overflow-visible shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="2.2" fill={strokeColor} />
    </svg>
  );
};
