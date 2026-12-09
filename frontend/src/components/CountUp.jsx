import React, { useEffect, useState } from 'react';

// ตัวเลขที่นับขึ้นไปถึงค่าเป้าหมาย (ปิดแอนิเมชันอัตโนมัติถ้าผู้ใช้ตั้ง reduced-motion)
export default function CountUp({ value, duration = 700 }) {
  const target = Number(value);
  const isNumber = Number.isFinite(target);
  const [display, setDisplay] = useState(isNumber ? 0 : value);

  useEffect(() => {
    if (!isNumber) { setDisplay(value); return; }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setDisplay(target); return; }
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, isNumber, value]);

  return <>{display}</>;
}
