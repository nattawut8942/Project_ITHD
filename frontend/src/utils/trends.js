// นับจำนวนเคสที่สร้างในแต่ละวัน ย้อนหลัง N วัน (รวมวันนี้) สำหรับกราฟแนวโน้ม
export const dailyCounts = (items = [], predicate = () => true, days = 7, dateField = 'created_at') => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const buckets = Array.from({ length: days }, () => 0);
  items.forEach((item) => {
    if (!predicate(item)) return;
    const d = new Date(item[dateField]);
    if (Number.isNaN(d.getTime())) return;
    d.setHours(0, 0, 0, 0);
    const diff = Math.round((today - d) / 86400000);
    if (diff >= 0 && diff < days) buckets[days - 1 - diff] += 1;
  });
  return buckets;
};
