import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, LayoutDashboard, FileText, Database, Users, ScrollText, Ticket, LogOut, CornerDownLeft, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Command palette: กด Ctrl+K (หรือ ⌘K) เพื่อค้นหาและไปยังหน้าต่าง ๆ ด้วยคีย์บอร์ด
export default function CommandPalette() {
  const { user, can, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const isITStaff = ['admin', 'it_staff'].includes(user?.role);

  const commands = useMemo(() => {
    const list = [
      { id: 'desk', label: 'เคสทั้งหมด (Service Desk)', hint: 'หน้าหลัก', icon: Ticket, run: () => navigate('/') },
      { id: 'dash', label: 'Dashboard', hint: 'ภาพรวม', icon: LayoutDashboard, run: () => navigate('/dashboard') },
      { id: 'report', label: 'รายงาน', hint: 'Report', icon: FileText, run: () => navigate('/report') },
    ];
    if (isITStaff) list.push({ id: 'admin', label: 'มุมมองผู้ดูแล', hint: 'Admin', icon: Ticket, run: () => navigate('/admin') });
    if (can('master.view')) list.push({ id: 'master', label: 'Master Data', hint: 'จัดการตัวเลือก', icon: Database, run: () => navigate('/master') });
    if (can('users.view')) list.push({ id: 'users', label: 'จัดการผู้ใช้', hint: 'Users', icon: Users, run: () => navigate('/admin/users') });
    if (can('roles.manage')) list.push({ id: 'permissions', label: 'สิทธิ์ตามบทบาท', hint: 'Permissions', icon: KeyRound, run: () => navigate('/admin/permissions') });
    if (can('logs.view')) list.push({ id: 'logs', label: 'Login Logs', hint: 'ประวัติการเข้าใช้', icon: ScrollText, run: () => navigate('/admin/login-logs') });
    list.push({ id: 'logout', label: 'ออกจากระบบ', hint: 'Logout', icon: LogOut, run: () => { logout(); navigate('/login'); } });
    return list;
  }, [isITStaff, can, navigate, logout]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(c => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
  }, [commands, query]);

  // เปิด/ปิดด้วย Ctrl+K
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(o => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => { setActive(0); }, [query]);

  if (!user || !open) return null;

  const choose = (cmd) => {
    setOpen(false);
    cmd.run();
  };

  const onInputKey = (e) => {
    if (e.key === 'Escape') { setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); choose(results[active]); }
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="ค้นหาคำสั่ง">
      <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-sm animate-fade" onClick={() => setOpen(false)} />
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/60 bg-surface/90 shadow-lift backdrop-blur-xl animate-modal-pop">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            placeholder="ค้นหาหน้า หรือคำสั่ง..."
            aria-label="ค้นหาคำสั่ง"
            className="flex-1 bg-transparent text-sm font-semibold text-ink placeholder:text-muted focus:outline-none"
          />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-xs font-bold text-muted">Esc</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-2 custom-scrollbar" role="listbox">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-xs text-muted">ไม่พบคำสั่งที่ตรงกับ "{query}"</li>
          )}
          {results.map((cmd, i) => {
            const Icon = cmd.icon;
            const isActive = i === active;
            return (
              <li key={cmd.id} role="option" aria-selected={isActive}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(cmd)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${isActive ? 'bg-ink text-white' : 'text-ink hover:bg-paper'}`}
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isActive ? 'bg-white/15' : 'bg-paper'}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="flex-1 text-sm font-semibold">{cmd.label}</span>
                  <span className={`text-xs ${isActive ? 'text-white/70' : 'text-muted'}`}>{cmd.hint}</span>
                  {isActive && <CornerDownLeft className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
