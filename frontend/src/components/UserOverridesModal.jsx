// frontend/src/components/UserOverridesModal.jsx
// สิทธิ์รายบุคคล: ตารางหน้า × การกระทำ (ดู / เพิ่ม / แก้ไข / ลบ) + สิทธิ์เฉพาะหน้าเป็นชิป
// ช่องที่ติ๊กคือสิทธิ์ที่ใช้จริง ถ้าต่างจากบทบาทจะบันทึกเป็น grant/revoke ให้อัตโนมัติ
import React, { useEffect, useMemo, useState } from 'react';
import { API_BASE } from '../config/api';
import { X, Loader2, AlertCircle, CheckCircle2, Search, RotateCcw, Eraser, Check, Lock } from 'lucide-react';

const MODULE_LABEL = {
    master: 'Master Data',
    users: 'ผู้ใช้',
    roles: 'การจัดการสิทธิ์',
    logs: 'ประวัติการใช้งาน',
    tickets: 'เคส',
};
// การกระทำที่แสดงเป็นคอลัมน์ ส่วนที่เหลือแสดงเป็นชิป "สิทธิ์เฉพาะหน้า"
const COLUMNS = [
    { key: 'view', label: 'ดู' },
    { key: 'create', label: 'เพิ่ม' },
    { key: 'edit', label: 'แก้ไข' },
    { key: 'delete', label: 'ลบ' },
];
const COLUMN_KEYS = COLUMNS.map(c => c.key);

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken')}` });
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

export default function UserOverridesModal({ empCode, name, selfEmpCode, onClose, onSaved }) {
    const [data, setData] = useState(null);
    const [initial, setInitial] = useState(new Set());
    const [effective, setEffective] = useState(new Set());
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState(null);
    const [query, setQuery] = useState('');

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            try {
                const res = await fetch(`${API_BASE}/admin/permissions/users/${encodeURIComponent(empCode)}`, { headers: authHeaders() });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json.success) throw new Error(json.message || `โหลดสิทธิ์ไม่สำเร็จ (HTTP ${res.status})`);
                if (cancelled) return;
                const eff = new Set(json.data.effective || []);
                setData(json.data);
                setInitial(new Set(eff));
                setEffective(eff);
            } catch (e) {
                if (!cancelled) setNotice({ type: 'error', text: e.message });
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [empCode]);

    const catalog = useMemo(() => data?.permissions || [], [data]);
    const roleSet = useMemo(() => new Set(data?.rolePermissions || []), [data]);
    const lockedList = data?.lockedPermissions || [];

    // admin ต้องมีสิทธิ์ที่ระบบล็อกไว้เสมอ / ห้ามถอน roles.manage ของตัวเอง
    const lockedFor = (code) => data?.role === 'admin' && lockedList.includes(code);
    const selfLockedFor = (code) => code === 'roles.manage' && !!selfEmpCode
        && (empCode || '').trim().toUpperCase() === selfEmpCode.trim().toUpperCase();
    const disabledFor = (code) => saving || lockedFor(code) || selfLockedFor(code);

    const toggle = (code) => {
        if (disabledFor(code)) return;
        setEffective(prev => {
            const next = new Set(prev);
            if (next.has(code)) next.delete(code); else next.add(code);
            return next;
        });
    };

    const setMany = (codes, on) => {
        setEffective(prev => {
            const next = new Set(prev);
            codes.forEach(code => {
                if (disabledFor(code)) return;
                if (on) next.add(code); else next.delete(code);
            });
            return next;
        });
    };

    const resetToRole = () => setEffective(new Set(roleSet));
    const clearAll = () => setEffective(new Set(catalog.filter(p => lockedFor(p.code) || selfLockedFor(p.code)).map(p => p.code)));

    // กรองตามคำค้น แล้วจัดกลุ่มตามหน้า (module)
    const groups = useMemo(() => {
        const q = query.trim().toLowerCase();
        const m = new Map();
        catalog.forEach(p => {
            const hit = !q || p.nameTh.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
                || (MODULE_LABEL[p.module] || p.module).toLowerCase().includes(q);
            if (!hit) return;
            if (!m.has(p.module)) m.set(p.module, []);
            m.get(p.module).push(p);
        });
        return [...m.entries()];
    }, [catalog, query]);

    const grantedCount = catalog.filter(p => effective.has(p.code)).length;
    const percent = catalog.length ? Math.round((grantedCount / catalog.length) * 100) : 0;
    const dirty = !sameSet(effective, initial);

    // สร้างรายการ override จากผลต่างระหว่างสิทธิ์ที่เลือกกับสิทธิ์ของบทบาท
    const buildOverrides = () => {
        const list = [];
        catalog.forEach(p => {
            const on = effective.has(p.code);
            const base = roleSet.has(p.code);
            if (on && !base) list.push({ perm: p.code, mode: 'grant' });
            else if (!on && base) list.push({ perm: p.code, mode: 'revoke' });
        });
        return list;
    };

    const save = async () => {
        setSaving(true);
        setNotice(null);
        try {
            const res = await fetch(`${API_BASE}/admin/permissions/users/${encodeURIComponent(empCode)}`, {
                method: 'PUT',
                headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                body: JSON.stringify({ overrides: buildOverrides() }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.success) throw new Error(json.message || 'บันทึกไม่สำเร็จ');
            onSaved?.(json.message);
            onClose();
        } catch (e) {
            setNotice({ type: 'error', text: e.message });
        } finally {
            setSaving(false);
        }
    };

    const renderCell = (perm) => {
        const on = effective.has(perm.code);
        const overridden = on !== roleSet.has(perm.code);
        const disabled = disabledFor(perm.code);
        return (
            <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={perm.nameTh}
                title={`${perm.code}${overridden ? ' (ปรับจากบทบาท)' : ''}${lockedFor(perm.code) ? ' · ล็อกสำหรับ admin' : ''}`}
                disabled={disabled}
                onClick={() => toggle(perm.code)}
                className={`relative mx-auto flex h-6 w-6 items-center justify-center rounded-md border-2 transition
                    ${on ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-300 bg-surface hover:border-violet-400'}
                    ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
                {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                {overridden && <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-amber-400" />}
                {lockedFor(perm.code) && <Lock className="absolute -bottom-1.5 -right-1.5 h-3 w-3 rounded-full bg-surface text-muted" />}
            </button>
        );
    };

    const ring = (
        <svg viewBox="0 0 40 40" className="h-11 w-11 -rotate-90" aria-label={`ใช้สิทธิ์แล้ว ${percent}%`}>
            <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="4" />
            <circle cx="20" cy="20" r="16" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round"
                strokeDasharray={`${(percent / 100) * 100.5} 100.5`} />
        </svg>
    );

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-3 sm:p-6" role="dialog" aria-modal="true">
            <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
                <header className="flex items-center justify-between gap-4 bg-gradient-to-r from-violet-700 to-indigo-600 px-6 py-4 text-white">
                    <div>
                        <h2 className="font-display text-lg font-bold">สิทธิ์ของ {name || empCode}</h2>
                        <p className="text-xs text-violet-100">
                            รหัส {empCode} · บทบาทเริ่มต้น: {data?.role || '-'}
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="relative flex items-center justify-center" title="สัดส่วนสิทธิ์ที่ใช้งานได้">
                            {ring}
                            <span className="absolute text-[11px] font-bold">{percent}%</span>
                        </div>
                        <button type="button" onClick={onClose} aria-label="ปิด" className="rounded-lg p-2 hover:bg-white/10">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </header>

                <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-3">
                    <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-line bg-paper px-3 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-500/10">
                        <Search className="h-4 w-4 shrink-0 text-muted" />
                        <input
                            type="search"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder="ค้นหาหน้าหรือสิทธิ์..."
                            className="w-full bg-transparent py-2 text-sm placeholder:text-muted focus:outline-none"
                        />
                    </label>
                    <button type="button" onClick={resetToRole} disabled={saving || loading} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-slate-700 hover:bg-paper disabled:opacity-40">
                        <RotateCcw className="h-3.5 w-3.5" /> ใช้ค่าตั้งต้นตามบทบาท
                    </button>
                    <button type="button" onClick={clearAll} disabled={saving || loading} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-40">
                        <Eraser className="h-3.5 w-3.5" /> ล้างทั้งหมด
                    </button>
                </div>

                {notice && (
                    <div role="status" className={`mx-6 mt-3 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-teal-200 bg-teal-50 text-teal-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                        {notice.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                        {notice.text}
                    </div>
                )}

                <div className="flex-1 overflow-auto px-6 pb-4">
                    {loading ? (
                        <div className="flex items-center justify-center gap-2 py-20 text-muted">
                            <Loader2 className="h-5 w-5 animate-spin" /> กำลังโหลด...
                        </div>
                    ) : (
                        <table className="w-full border-separate border-spacing-y-1 text-sm">
                            <thead className="sticky top-0 z-10 bg-surface">
                                <tr className="text-xs text-muted">
                                    <th className="min-w-[200px] py-2 text-left font-semibold">หน้า / สิทธิ์</th>
                                    {COLUMNS.map(c => (
                                        <th key={c.key} className="w-16 py-2 text-center font-semibold">{c.label}</th>
                                    ))}
                                    <th className="py-2 text-left font-semibold">สิทธิ์เฉพาะหน้า</th>
                                    <th className="w-24 py-2 text-right font-semibold">ทั้งแถว</th>
                                </tr>
                            </thead>
                            <tbody>
                                {groups.map(([mod, items]) => {
                                    const columnItems = COLUMNS.map(c => items.find(p => p.actionName === c.key) || null);
                                    const chips = items.filter(p => !COLUMN_KEYS.includes(p.actionName));
                                    const rowCodes = items.map(p => p.code);
                                    const rowOn = rowCodes.filter(c => effective.has(c)).length;
                                    const allOn = rowOn === rowCodes.length;
                                    return (
                                        <React.Fragment key={mod}>
                                            <tr className="align-middle">
                                                <td className="min-w-[200px] rounded-l-lg bg-paper/60 px-3 py-2.5">
                                                    <p className="whitespace-nowrap font-semibold text-ink">{MODULE_LABEL[mod] || mod}</p>
                                                    <p className="text-xs text-muted">เลือกแล้ว {rowOn}/{rowCodes.length}</p>
                                                </td>
                                                {columnItems.map((p, i) => (
                                                    <td key={COLUMNS[i].key} className="bg-paper/60 text-center">
                                                        {p ? renderCell(p) : <span className="text-muted">—</span>}
                                                    </td>
                                                ))}
                                                <td className="bg-paper/60 px-3 py-2">
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {chips.length === 0 && <span className="text-xs text-muted">—</span>}
                                                        {chips.map(p => {
                                                            const on = effective.has(p.code);
                                                            const dis = disabledFor(p.code);
                                                            return (
                                                                <button
                                                                    key={p.code}
                                                                    type="button"
                                                                    role="checkbox"
                                                                    aria-checked={on}
                                                                    disabled={dis}
                                                                    onClick={() => toggle(p.code)}
                                                                    title={p.code}
                                                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition
                                                                        ${on ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-line bg-surface text-muted hover:border-violet-300'}
                                                                        ${dis ? 'cursor-not-allowed opacity-60' : ''}`}
                                                                >
                                                                    {on && <Check className="h-3 w-3" strokeWidth={3} />}
                                                                    {p.nameTh}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </td>
                                                <td className="rounded-r-lg bg-paper/60 px-3 py-2 text-right">
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() => setMany(rowCodes, !allOn)}
                                                        className={`text-xs font-semibold hover:underline disabled:opacity-40 ${allOn ? 'text-rose-600' : 'text-violet-700'}`}
                                                    >
                                                        {allOn ? 'ล้าง' : 'ให้ทั้งหมด'}
                                                    </button>
                                                </td>
                                            </tr>
                                        </React.Fragment>
                                    );
                                })}
                                {groups.length === 0 && (
                                    <tr><td colSpan={COLUMNS.length + 3} className="py-10 text-center text-muted">ไม่พบรายการที่ค้นหา</td></tr>
                                )}
                            </tbody>
                        </table>
                    )}
                </div>

                <footer className="flex items-center justify-between gap-3 border-t border-line px-6 py-4">
                    <div className="flex items-center gap-3 text-xs text-muted">
                        <span>เลือกแล้ว <b className="text-ink">{grantedCount}</b> / {catalog.length}</span>
                        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> ปรับจากบทบาท</span>
                        <span className="hidden sm:inline">สิทธิ์จะมีผลเมื่อผู้ใช้เข้าสู่ระบบใหม่</span>
                    </div>
                    <div className="flex gap-2">
                        <button type="button" onClick={onClose} disabled={saving} className="inline-flex min-h-[40px] items-center rounded-lg border border-line bg-surface px-4 text-xs font-semibold text-slate-700 hover:bg-paper disabled:opacity-40">
                            ยกเลิก
                        </button>
                        <button type="button" onClick={save} disabled={loading || saving || !dirty} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-violet-700 px-5 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-40">
                            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก
                        </button>
                    </div>
                </footer>
            </div>
        </div>
    );
}
