// ส่งออกรายการเคสเป็นไฟล์ CSV (เปิดได้ด้วย Excel; ใส่ BOM ให้ภาษาไทยไม่เพี้ยน)
const COLUMNS = [
  ['req_id', 'เลขที่'],
  ['id', 'ID'],
  ['problem_type_name', 'ประเภทปัญหา'],
  ['problem_subtype_name', 'หัวข้อย่อย'],
  ['project_name', 'โครงการ'],
  ['location', 'สถานที่'],
  ['priority', 'ความเร่งด่วน'],
  ['status', 'สถานะ'],
  ['requester_name', 'ผู้แจ้ง'],
  ['assigned_name', 'ผู้รับผิดชอบ'],
  ['created_at', 'วันที่แจ้ง'],
];

const escapeCell = (value) => {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportTicketsCsv(rows, filename = `tickets-${new Date().toISOString().slice(0, 10)}.csv`) {
  const header = COLUMNS.map(([, label]) => escapeCell(label)).join(',');
  const body = rows.map(r => COLUMNS.map(([key]) => escapeCell(r[key])).join(','));
  const blob = new Blob(['﻿' + [header, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
