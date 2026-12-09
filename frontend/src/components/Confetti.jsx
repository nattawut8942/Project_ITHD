import React, { useEffect, useMemo, useRef } from 'react';

const COLORS = ['#4f46e5', '#2563eb', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];

// ละอองสีเล็ก ๆ ตอนปิดเคสสำเร็จ (แสดงครั้งเดียวแล้วหายเอง; ไม่แสดงถ้าผู้ใช้ตั้ง reduced-motion)
export default function Confetti({ count = 36, onDone }) {
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => ({
    id: i,
    left: Math.random() * 100,
    delay: Math.random() * 0.25,
    duration: 1.4 + Math.random() * 0.9,
    drift: (Math.random() - 0.5) * 160,
    rotate: Math.random() * 720,
    color: COLORS[i % COLORS.length],
    size: 6 + Math.random() * 6,
  })), [count]);

  // เก็บ onDone ไว้ใน ref เพื่อไม่ให้ตัวจับเวลารีเซ็ตทุกครั้งที่ parent re-render
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => doneRef.current?.(), reduce ? 0 : 2600);
    return () => clearTimeout(t);
  }, []);

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[160] overflow-hidden" aria-hidden="true">
      {pieces.map(p => (
        <span
          key={p.id}
          className="absolute top-0 block rounded-sm"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.45,
            background: p.color,
            animation: `confetti-fall ${p.duration}s cubic-bezier(0.22, 0.61, 0.36, 1) ${p.delay}s forwards`,
            '--drift': `${p.drift}px`,
            '--spin': `${p.rotate}deg`,
          }}
        />
      ))}
    </div>
  );
}
