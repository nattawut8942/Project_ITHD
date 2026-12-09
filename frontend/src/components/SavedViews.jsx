import React, { useEffect, useState } from 'react';
import { Bookmark, Check, X, Trash2 } from 'lucide-react';

const STORAGE_KEY = 'ithd.savedViews.v1';

function readViews() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
}

// บันทึกชุดตัวกรองปัจจุบันเป็น "มุมมอง" ไว้ใช้ซ้ำ (เก็บในเบราว์เซอร์นี้)
// current = ค่าตัวกรองปัจจุบัน, onApply(filters) = ใช้มุมมองที่เลือก
export default function SavedViews({ current, onApply, hasActive }) {
  const [views, setViews] = useState(readViews);
  const [selectedId, setSelectedId] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(views)); }, [views]);

  const save = () => {
    const label = name.trim();
    if (!label) return;
    const view = { id: String(Date.now()), name: label, filters: current };
    setViews(v => [...v, view]);
    setSelectedId(view.id);
    setNaming(false);
    setName('');
  };

  const apply = (id) => {
    setSelectedId(id);
    const view = views.find(v => v.id === id);
    if (view) onApply(view.filters);
  };

  const remove = () => {
    if (!selectedId) return;
    setViews(v => v.filter(x => x.id !== selectedId));
    setSelectedId('');
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {views.length > 0 && (
        <select
          value={selectedId}
          onChange={e => e.target.value ? apply(e.target.value) : setSelectedId('')}
          aria-label="มุมมองที่บันทึกไว้"
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-soft focus:outline-none focus:border-ink"
        >
          <option value="">มุมมองที่บันทึก...</option>
          {views.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      )}
      {selectedId && (
        <button type="button" onClick={remove} aria-label="ลบมุมมองนี้" className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600 transition-colors">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
      {hasActive && !naming && (
        <button
          type="button"
          onClick={() => setNaming(true)}
          className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:border-ink-soft"
        >
          <Bookmark className="h-3.5 w-3.5" /> บันทึกมุมมอง
        </button>
      )}
      {naming && (
        <form onSubmit={e => { e.preventDefault(); save(); }} className="flex items-center gap-1">
          <input
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Escape' && setNaming(false)}
            placeholder="ชื่อมุมมอง"
            aria-label="ชื่อมุมมอง"
            className="w-36 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink focus:outline-none focus:border-ink"
          />
          <button type="submit" disabled={!name.trim()} aria-label="บันทึก" className="rounded-lg bg-ink p-1.5 text-white disabled:opacity-40">
            <Check className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => setNaming(false)} aria-label="ยกเลิก" className="rounded-lg p-1.5 text-muted hover:bg-paper">
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      )}
    </div>
  );
}
