// เอฟเฟกต์เมาส์สำหรับการ์ด: แสงไล่ตามขอบ และเอียงเล็กน้อยไปทางตำแหน่งเมาส์
// ปิดการเอียงเมื่อผู้ใช้ตั้งค่า reduce motion ไว้ และไม่ใช้บนหน้าจอสัมผัส
const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isTouch = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export const spotlightProps = {
  onMouseMove: (e) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    if (!reduceMotion() && !isTouch()) {
      const rx = ((y / r.height) - 0.5) * -5;
      const ry = ((x / r.width) - 0.5) * 5;
      el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`;
    }
  },
  onMouseLeave: (e) => {
    e.currentTarget.style.transform = '';
  },
};

// เฉพาะแสงไล่ตามขอบ (ไม่เอียง) สำหรับการ์ดที่มีเนื้อหามาก
export const spotlightOnlyProps = {
  onMouseMove: (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  },
};
