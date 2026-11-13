import React from 'react';

// กราฟเส้นเล็กแสดงแนวโน้ม (ไม่มีแกนและตัวเลข) ใช้บนการ์ด KPI
export default function Sparkline({ values = [], className = '', stroke = '#3b82f6' }) {
  const w = 120;
  const h = 36;
  if (!values.length) return null;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const points = values.map((v, i) => [i * step, h - (v / max) * (h - 4) - 2]);
  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w},${h} L0,${h} Z`;
  const id = `spark-${stroke.replace('#', '')}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`h-9 w-28 ${className}`} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.25" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
