// frontend/src/components/PermissionMatrix.jsx
// ตารางกำหนดสิทธิ์ของแต่ละบทบาท (ใช้ในหน้า Master Data ส่วน "สิทธิ์ตามบทบาท") ต้องมีสิทธิ์ roles.manage
import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_BASE } from '../config/api';
import { KeyRound, Save, X, Loader2, Lock, AlertCircle, CheckCircle2 } from 'lucide-react';

const ROLE_ORDER = ['admin', 'it_staff', 'user'];
const ROLE_LABEL = { admin: 'ผู้ดูแลระบบ', it_staff: 'เจ้าหน้าที่ IT', user: 'ผู้ใช้ทั่วไป' };
const MODULE_LABEL = {
    master: 'Master Data',
    users: 'ผู้ใช้',
    roles: 'การจัดการสิทธิ์',
    logs: 'ประวัติการใช้งาน',
    tickets: 'เคส',
};
const ROLES_MANAGE = 'roles.manage';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken')}` });
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

export default function PermissionMatrix() {
    const { user, can } = useAuth();
    const canManage = can(ROLES_MANAGE);

    const [catalog, setCatalog] = useState([]);
    const [roles, setRoles] = useState([]);
    const [lockedPerms, setLockedPerms] = useState([]);
    const [saved, setSaved] = useState({});   // role -> Set สิทธิ์ที่บันทึกแล้ว
    const [draft, setDraft] = useState({});   // role -> Set สิทธิ์ที่กำลังแก้
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState(null);

    const load = async () => {
        setLoading(true);
        try {
            const res = await fetch(`${API_BASE}/admin/permissions/matrix`, { headers: authHeaders() });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.message || `โหลดข้อมูลสิทธิ์ไม่สำเร็จ (HTTP ${res.status})`);
            const d = data.data;
            const nextSaved = {};
            (d.roles || []).forEach(r => { nextSaved[r.code] = new Set(r.permissions || []); });
            setCatalog(d.permissions || []);
            setRoles(d.roles || []);
            setLockedPerms(d.lockedPermissions || []);
            setSaved(nextSaved);
            setDraft(Object.fromEntries(Object.entries(nextSaved).map(([k, v]) => [k, new Set(v)])));
        } catch (e) {
            setNotice({ type: 'error', text: e.message });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (canManage) load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canManage]);

    useEffect(() => {
        if (!notice) return;
        const t = setTimeout(() => setNotice(null), 4000);
        return () => clearTimeout(t);
    }, [notice]);

    const orderedRoles = useMemo(
        () => ROLE_ORDER.map(code => roles.find(r => r.code === code)).filter(Boolean),
        [roles]
    );

    // จัดกลุ่มรายการสิทธิ์ตามโมดูล เช่น master, users
    const groups = useMemo(() => {
        const m = new Map();
        catalog.forEach(p => {
            if (!m.has(p.module)) m.set(p.module, []);
            m.get(p.module).push(p);
        });
        return [...m.entries()];
    }, [catalog]);

    const dirtyRoles = orderedRoles
        .map(r => r.code)
        .filter(code => draft[code] && saved[code] && !sameSet(draft[code], saved[code]));

    // admin ต้องมีสิทธิ์ที่ระบบล็อกไว้เสมอ
    const isLockedFor = (roleCode, perm) => roleCode === 'admin' && lockedPerms.includes(perm);
    // ห้ามถอน roles.manage ของบทบาทที่ตัวเองใช้อยู่ (กันล็อกตัวเอง)
    const isSelfLockedFor = (roleCode, perm) => perm === ROLES_MANAGE && user?.role === roleCode;
    const isDisabled = (roleCode, perm) => saving || isLockedFor(roleCode, perm) || isSelfLockedFor(roleCode, perm);

    const togglePerm = (roleCode, perm) => {
        setDraft(d => {
            const next = new Set(d[roleCode] || []);
            if (next.has(perm)) next.delete(perm); else next.add(perm);
            return { ...d, [roleCode]: next };
        });
    };

    const toggleColumn = (roleCode) => {
        setDraft(d => {
            const current = d[roleCode] || new Set();
            const allOn = catalog.every(p => current.has(p.code));
            const next = allOn
                ? new Set(catalog.filter(p => isLockedFor(roleCode, p.code) || isSelfLockedFor(roleCode, p.code)).map(p => p.code))
                : new Set(catalog.map(p => p.code));
            return { ...d, [roleCode]: next };
        });
    };

    const discard = () => {
        setDraft(Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, new Set(v)])));
    };

    const save = async () => {
        if (dirtyRoles.length === 0) return;
        setSaving(true);
        try {
            for (const code of dirtyRoles) {
                const res = await fetch(`${API_BASE}/admin/permissions/matrix/${encodeURIComponent(code)}`, {
                    method: 'PUT',
                    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                    body: JSON.stringify({ permissions: [...draft[code]] }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) {
                    throw new Error(`${ROLE_LABEL[code]}: ${data.message || 'บันทึกไม่สำเร็จ'}`);
                }
            }
            setNotice({ type: 'ok', text: `บันทึกสิทธิ์ของ ${dirtyRoles.length} บทบาทแล้ว (มีผลเมื่อผู้ใช้เข้าสู่ระบบใหม่)` });
        } catch (e) {
            setNotice({ type: 'error', text: e.message });
        } finally {
            setSaving(false);
            await load();
        }
    };

    if (!canManage) return null;

    return (
        <div className="w-full flex flex-col gap-4">
            <div className="flex items-center gap-3 pb-3 border-b border-line">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                    <KeyRound className="w-5 h-5" />
                </span>
                <div>
                    <h2 className="text-lg font-bold text-ink">สิทธิ์ตามบทบาท</h2>
                    <p className="text-xs text-muted mt-0.5">กำหนดว่าแต่ละบทบาททำอะไรได้บ้าง เช่น เพิ่ม แก้ไข หรือลบข้อมูลในแต่ละหน้า</p>
                </div>
            </div>

            {notice && (
                <div role="status" className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-semibold ${notice.type === 'ok' ? 'border-teal-200 bg-teal-50 text-teal-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                    {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    {notice.text}
                </div>
            )}

            <div className="bg-white rounded-lg border border-line shadow-soft overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-20 text-muted gap-2">
                        <Loader2 className="w-5 h-5 animate-spin" /> กำลังโหลด...
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-surface border-b border-line">
                                <tr>
                                    <th className="text-left px-6 py-3 font-semibold text-muted">ฟังก์ชัน</th>
                                    {orderedRoles.map(r => (
                                        <th key={r.code} className="px-4 py-3 text-center min-w-[150px]">
                                            <div className="font-bold text-ink">{ROLE_LABEL[r.code] || r.name}</div>
                                            <div className="text-xs font-normal text-muted">{r.userCount.toLocaleString('th-TH')} คน</div>
                                            <button
                                                type="button"
                                                onClick={() => toggleColumn(r.code)}
                                                disabled={saving}
                                                className="mt-1.5 text-xs font-semibold text-violet-700 hover:underline disabled:opacity-50"
                                            >
                                                {catalog.every(p => draft[r.code]?.has(p.code)) ? 'ล้างทั้งหมด' : 'เลือกทั้งหมด'}
                                            </button>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {groups.map(([mod, items]) => (
                                    <React.Fragment key={mod}>
                                        <tr className="bg-paper">
                                            <td colSpan={orderedRoles.length + 1} className="px-6 py-2 text-xs font-bold text-ink-soft">
                                                {MODULE_LABEL[mod] || mod}
                                            </td>
                                        </tr>
                                        {items.map(p => (
                                            <tr key={p.code} className="border-b border-line hover:bg-paper/60">
                                                <td className="px-6 py-3">
                                                    <p className="font-semibold text-ink">{p.nameTh}</p>
                                                    <p className="text-xs font-mono text-muted">{p.code}</p>
                                                </td>
                                                {orderedRoles.map(r => {
                                                    const checked = !!draft[r.code]?.has(p.code);
                                                    const locked = isLockedFor(r.code, p.code);
                                                    const selfLocked = isSelfLockedFor(r.code, p.code);
                                                    return (
                                                        <td key={r.code} className="px-4 py-3 text-center">
                                                            <span className="inline-flex items-center gap-1">
                                                                <input
                                                                    type="checkbox"
                                                                    className="w-4 h-4 accent-violet-700 disabled:opacity-50"
                                                                    checked={checked}
                                                                    disabled={isDisabled(r.code, p.code)}
                                                                    onChange={() => togglePerm(r.code, p.code)}
                                                                    aria-label={`${ROLE_LABEL[r.code]} — ${p.nameTh}`}
                                                                />
                                                                {(locked || selfLocked) && (
                                                                    <Lock
                                                                        className="w-3 h-3 text-muted"
                                                                        aria-label={locked ? 'ล็อกไว้สำหรับ admin' : 'ห้ามถอนสิทธิ์ของบทบาทที่คุณใช้อยู่'}
                                                                    />
                                                                )}
                                                            </span>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </React.Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <footer className="border-t border-line bg-surface px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <p className="text-xs text-muted">
                        {dirtyRoles.length > 0
                            ? `มีการเปลี่ยนแปลงที่ยังไม่บันทึก ${dirtyRoles.length} บทบาท`
                            : 'สิทธิ์ที่บันทึกจะมีผลเมื่อผู้ใช้เข้าสู่ระบบใหม่'}
                    </p>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={discard}
                            disabled={dirtyRoles.length === 0 || saving}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-line bg-surface px-4 text-xs font-semibold text-slate-700 hover:bg-paper disabled:opacity-40"
                        >
                            <X className="w-3.5 h-3.5" /> ยกเลิก
                        </button>
                        <button
                            type="button"
                            onClick={save}
                            disabled={dirtyRoles.length === 0 || saving}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-ink px-4 text-xs font-semibold text-white hover:bg-ink-soft disabled:opacity-40"
                        >
                            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} บันทึกสิทธิ์
                        </button>
                    </div>
                </footer>
            </div>
        </div>
    );
}
