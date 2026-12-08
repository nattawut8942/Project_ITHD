// frontend/src/pages/AdminLoginLogsPage.jsx
// ประวัติการใช้งาน (ดูได้เฉพาะผู้มีสิทธิ์ logs.view คือ admin) แยกเป็นแท็บ:
//   1) การเข้าสู่ระบบ  2) ประวัติเคส  3) การกระทำของ admin
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { API_BASE } from '../config/api';
import Sidebar from '../components/Sidebar';
import MobileNavbar from '../components/MobileNavbar';
import { Search, History, Loader2, CheckCircle2, XCircle, Filter } from 'lucide-react';
import { formatThaiDateTime, getActionLabel } from '../utils/styleHelpers';

const PAGE_SIZE = 50;

export const REASON_LABEL = {
    success: 'สำเร็จ',
    invalid_credentials: 'รหัสผ่านไม่ถูกต้อง',
    ad_timeout: 'ระบบยืนยันตัวตนไม่ตอบสนอง',
    ad_unavailable: 'เชื่อมต่อระบบยืนยันตัวตนไม่ได้',
    error: 'เกิดข้อผิดพลาดในระบบ',
};

// action ที่ admin ทำได้ (บันทึกใน dbo.ithd_admin_logs)
const ADMIN_ACTION_LABEL = {
    'Role Changed': 'เปลี่ยนบทบาทผู้ใช้',
    'Master Created': 'เพิ่ม master data',
    'Master Updated': 'แก้ไข master data',
    'Master Deleted': 'ปิดใช้งาน master data',
    'Master Reordered': 'จัดลำดับ master data',
};

// action ในประวัติเคสที่ใช้กรองได้ (ค่าที่ไม่อยู่ในรายการ ดูได้ที่ "ทั้งหมด")
const TICKET_ACTION_OPTIONS = [
    'Admin Corrected', 'Requester Edited', 'Helper Added', 'Helper Removed',
    'Priority Changed', 'Assigned', 'Comment',
];

// บทบาทของผู้ทำ (บทบาทปัจจุบันจากระบบ ไม่ใช่ตอนที่ทำ)
const ROLE_LABEL = {
    admin: 'ผู้ดูแลระบบ',
    it_staff: 'เจ้าหน้าที่ IT',
    user: 'ผู้ใช้ทั่วไป',
};

const TABS = [
    { key: 'login', label: 'การเข้าสู่ระบบ', endpoint: 'login-logs' },
    { key: 'tickets', label: 'ประวัติเคส', endpoint: 'ticket-history' },
    { key: 'admin', label: 'การกระทำของ admin', endpoint: 'admin-logs' },
];

const EMPTY_FILTERS = { empCode: '', username: '', success: 'all', actionType: 'all', actor: '', reqId: '', role: 'all', from: '', to: '' };

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken')}` });

const inputClass = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-ink focus:outline-none focus:ring-4 focus:ring-ink/10';

function buildParams(tab, applied, page) {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    const put = (key, value) => { if (value && String(value).trim()) params.set(key, String(value).trim()); };
    if (tab === 'login') {
        put('empCode', applied.empCode);
        put('username', applied.username);
        if (applied.success !== 'all') params.set('success', applied.success);
        if (applied.role !== 'all') params.set('role', applied.role);
    } else if (tab === 'tickets') {
        if (applied.actionType !== 'all') params.set('actionType', applied.actionType);
        put('actor', applied.actor);
        put('reqId', applied.reqId);
        if (applied.role !== 'all') params.set('role', applied.role);
    } else {
        if (applied.actionType !== 'all') params.set('actionType', applied.actionType);
        put('actor', applied.actor);
    }
    put('from', applied.from);
    put('to', applied.to);
    return params;
}

function DateRange({ filters, setFilters }) {
    return (
        <div className="grid grid-cols-2 gap-2">
            <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">ตั้งแต่</span>
                <input type="date" value={filters.from} onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} className={inputClass} />
            </label>
            <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">ถึง</span>
                <input type="date" value={filters.to} onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} className={inputClass} />
            </label>
        </div>
    );
}

function Field({ label, children }) {
    return (
        <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
            {children}
        </label>
    );
}

function Empty() {
    return (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line bg-paper py-16 text-center">
            <Search className="w-8 h-8 text-slate-400" />
            <p className="font-semibold text-ink-soft">ไม่พบประวัติที่ตรงกับเงื่อนไข</p>
        </div>
    );
}

export default function AdminLoginLogsPage() {
    const { user, logout, can } = useAuth();
    const navigate = useNavigate();
    const canView = can('logs.view');
    const [mobileOpen, setMobileOpen] = useState(false);

    const [tab, setTab] = useState('login');
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [applied, setApplied] = useState(EMPTY_FILTERS);
    const [items, setItems] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!canView) navigate('/', { replace: true });
    }, [canView, navigate]);

    useEffect(() => {
        if (!canView) return;
        const endpoint = TABS.find(t => t.key === tab).endpoint;
        let cancelled = false;
        (async () => {
            setLoading(true);
            setError('');
            try {
                const res = await fetch(`${API_BASE}/admin/${endpoint}?${buildParams(tab, applied, page)}`, { headers: authHeaders() });
                const data = await res.json();
                if (!res.ok || !data.success) throw new Error(data.message || 'โหลดประวัติไม่สำเร็จ');
                if (!cancelled) {
                    setItems(data.data.items || []);
                    setTotal(data.data.total || 0);
                }
            } catch (e) {
                if (!cancelled) { setItems([]); setTotal(0); setError(e.message); }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [canView, tab, applied, page]);

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    const switchTab = (key) => {
        setTab(key);
        setFilters(EMPTY_FILTERS);
        setApplied(EMPTY_FILTERS);
        setPage(1);
    };

    const apply = (e) => {
        e?.preventDefault();
        setPage(1);
        setApplied(filters);
    };

    if (!canView) return null;

    const countLabel = total.toLocaleString('th-TH');

    return (
        <div className="min-h-screen bg-paper text-ink font-sans flex flex-col md:flex-row overflow-hidden">
            <MobileNavbar user={user} onMenuClick={() => setMobileOpen(true)} />
            <Sidebar user={user} isITStaff={true} logout={logout} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

            <main className="flex-1 flex flex-col h-screen overflow-hidden p-0 md:p-6">
                <div className="bg-surface rounded-lg shadow-soft flex flex-col h-full overflow-hidden border border-line">
                    <header className="px-6 py-5 border-b border-line bg-surface flex items-center gap-4 shrink-0">
                        <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                            <History className="w-6 h-6" />
                        </span>
                        <div>
                            <h1 className="font-display text-2xl font-bold text-ink">ประวัติการใช้งาน</h1>
                            <p className="text-sm text-muted mt-1">{TABS.find(t => t.key === tab).label} ({countLabel} รายการ)</p>
                        </div>
                    </header>

                    <nav className="flex gap-1 px-6 pt-3 border-b border-line bg-surface shrink-0 overflow-x-auto" role="tablist">
                        {TABS.map(t => (
                            <button
                                key={t.key}
                                type="button"
                                role="tab"
                                aria-selected={tab === t.key}
                                onClick={() => switchTab(t.key)}
                                className={`whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${tab === t.key ? 'border-ink text-ink' : 'border-transparent text-slate-500 hover:text-ink'}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </nav>

                    <form onSubmit={apply} className="px-6 py-4 border-b border-line bg-surface grid grid-cols-1 md:grid-cols-5 gap-3 items-end shrink-0">
                        {tab === 'login' && (
                            <>
                                <Field label="รหัสพนักงาน">
                                    <input value={filters.empCode} onChange={e => setFilters(f => ({ ...f, empCode: e.target.value }))} className={inputClass} placeholder="เช่น 41329" />
                                </Field>
                                <Field label="ชื่อผู้ใช้">
                                    <input value={filters.username} onChange={e => setFilters(f => ({ ...f, username: e.target.value }))} className={inputClass} placeholder="ค้นหาบางส่วนได้" />
                                </Field>
                                <Field label="ผลการเข้าสู่ระบบ">
                                    <select value={filters.success} onChange={e => setFilters(f => ({ ...f, success: e.target.value }))} className={inputClass}>
                                        <option value="all">ทั้งหมด</option>
                                        <option value="true">สำเร็จ</option>
                                        <option value="false">ไม่สำเร็จ</option>
                                    </select>
                                </Field>
                                <Field label="บทบาท">
                                    <select value={filters.role} onChange={e => setFilters(f => ({ ...f, role: e.target.value }))} className={inputClass}>
                                        <option value="all">ทั้งหมด</option>
                                        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                    </select>
                                </Field>
                            </>
                        )}
                        {tab === 'tickets' && (
                            <>
                                <Field label="การกระทำ">
                                    <select value={filters.actionType} onChange={e => setFilters(f => ({ ...f, actionType: e.target.value }))} className={inputClass}>
                                        <option value="all">ทั้งหมด</option>
                                        {TICKET_ACTION_OPTIONS.map(a => <option key={a} value={a}>{getActionLabel(a)}</option>)}
                                    </select>
                                </Field>
                                <Field label="ผู้ทำ (รหัสหรือชื่อ)">
                                    <input value={filters.actor} onChange={e => setFilters(f => ({ ...f, actor: e.target.value }))} className={inputClass} />
                                </Field>
                                <Field label="เลขที่เคส">
                                    <input value={filters.reqId} onChange={e => setFilters(f => ({ ...f, reqId: e.target.value }))} className={inputClass} placeholder="เช่น 171126" />
                                </Field>
                                <Field label="บทบาทผู้ทำ">
                                    <select value={filters.role} onChange={e => setFilters(f => ({ ...f, role: e.target.value }))} className={inputClass}>
                                        <option value="all">ทั้งหมด</option>
                                        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                    </select>
                                </Field>
                            </>
                        )}
                        {tab === 'admin' && (
                            <>
                                <Field label="การกระทำ">
                                    <select value={filters.actionType} onChange={e => setFilters(f => ({ ...f, actionType: e.target.value }))} className={inputClass}>
                                        <option value="all">ทั้งหมด</option>
                                        {Object.entries(ADMIN_ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                    </select>
                                </Field>
                                <Field label="ผู้ทำ (รหัสหรือชื่อ)">
                                    <input value={filters.actor} onChange={e => setFilters(f => ({ ...f, actor: e.target.value }))} className={inputClass} />
                                </Field>
                            </>
                        )}
                        <DateRange filters={filters} setFilters={setFilters} />
                        <button type="submit" className="lift inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-soft hover:bg-ink-soft">
                            <Filter className="w-4 h-4" /> ค้นหา
                        </button>
                    </form>

                    <div className="flex-1 overflow-auto custom-scrollbar p-4 sm:p-6">
                        {error && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p>}
                        {loading ? (
                            <div className="flex items-center justify-center gap-3 py-20 text-muted">
                                <Loader2 className="w-5 h-5 animate-spin" /> กำลังโหลด...
                            </div>
                        ) : items.length === 0 ? (
                            <Empty />
                        ) : tab === 'login' ? (
                            <LoginTable items={items} />
                        ) : tab === 'tickets' ? (
                            <TicketTable items={items} />
                        ) : (
                            <AdminTable items={items} />
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-line bg-paper px-6 py-3 shrink-0">
                        <p className="text-xs font-semibold text-slate-600">หน้า {page} จาก {totalPages}</p>
                        <div className="flex gap-2">
                            <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="min-h-[36px] rounded-lg border border-line bg-surface px-4 text-xs font-semibold text-slate-700 hover:bg-paper disabled:opacity-40">ก่อนหน้า</button>
                            <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="min-h-[36px] rounded-lg border border-line bg-surface px-4 text-xs font-semibold text-slate-700 hover:bg-paper disabled:opacity-40">ถัดไป</button>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}

function TableShell({ headers, children }) {
    return (
        <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-paper text-xs font-semibold text-slate-600">
                    <tr>{headers.map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">{children}</tbody>
            </table>
        </div>
    );
}

function LoginTable({ items }) {
    return (
        <TableShell headers={['เวลา', 'ชื่อผู้ใช้', 'รหัสพนักงาน', 'บทบาท', 'ผล', 'สาเหตุ', 'IP', 'อุปกรณ์ / เบราว์เซอร์']}>
            {items.map(row => (
                <tr key={row.id} className="bg-surface hover:bg-paper transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{formatThaiDateTime(row.loggedAt)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{row.username}</td>
                    <td className="px-4 py-3 text-slate-700">{row.empCode || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{ROLE_LABEL[row.role] || '-'}</td>
                    <td className="px-4 py-3">
                        {row.success ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800"><CheckCircle2 className="w-3.5 h-3.5" /> สำเร็จ</span>
                        ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"><XCircle className="w-3.5 h-3.5" /> ไม่สำเร็จ</span>
                        )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{REASON_LABEL[row.reason] || row.reason || '-'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.ipAddress || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-500 max-w-[260px] truncate" title={row.userAgent || ''}>{row.userAgent || '-'}</td>
                </tr>
            ))}
        </TableShell>
    );
}

function TicketTable({ items }) {
    return (
        <TableShell headers={['เวลา', 'เลขที่เคส', 'การกระทำ', 'ผู้ทำ', 'บทบาท', 'รายละเอียด']}>
            {items.map(row => (
                <tr key={row.id} className="bg-surface hover:bg-paper transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{formatThaiDateTime(row.createdAt)}</td>
                    <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-slate-900">{row.reqId || '-'}</p>
                        <p className="max-w-[200px] truncate text-[11px] text-slate-500" title={row.projectName || ''}>{row.projectName || ''}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-800">{getActionLabel(row.actionType)}</td>
                    <td className="px-4 py-3 text-slate-700">{row.actorName || row.actorEmpCode || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{ROLE_LABEL[row.actorRole] || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-[360px] whitespace-pre-line" title={row.details || ''}>{row.details || '-'}</td>
                </tr>
            ))}
        </TableShell>
    );
}

function AdminTable({ items }) {
    return (
        <TableShell headers={['เวลา', 'การกระทำ', 'ผู้ทำ', 'เป้าหมาย', 'รายละเอียด']}>
            {items.map(row => (
                <tr key={row.id} className="bg-surface hover:bg-paper transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{formatThaiDateTime(row.createdAt)}</td>
                    <td className="px-4 py-3 text-slate-800">{ADMIN_ACTION_LABEL[row.actionType] || row.actionType}</td>
                    <td className="px-4 py-3 text-slate-700">{row.actorName || row.actorEmpCode || '-'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.target || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-[360px]" title={row.details || ''}>{row.details || '-'}</td>
                </tr>
            ))}
        </TableShell>
    );
}
