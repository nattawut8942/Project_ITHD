// frontend/src/pages/MasterDataPage.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/Sidebar';
import MobileNavbar from '../components/MobileNavbar';
import ConfirmModal from '../components/ConfirmModal';
import ToastNotification from '../components/ToastNotification';
import PermissionMatrix from '../components/PermissionMatrix';
import { Plus, Pencil, Trash2, X, Check, ChevronDown, ChevronRight, GripVertical, Database, ArrowDown, ArrowUp, Power, PowerOff } from 'lucide-react';
import { API_BASE } from '../config/api';

const SECTIONS = [
  { key: 'problem_types', label: 'Problem Types', hasParent: false, parentKey: null, parentLabel: null },
  { key: 'problem_subtypes', label: 'Problem Subtypes', hasParent: true, parentKey: 'problem_types', parentLabel: 'Problem Types' },
  { key: 'locations', label: 'Locations', hasParent: false, parentKey: null, parentLabel: null },
  { key: 'sub_locations', label: 'Sub-Locations', hasParent: true, parentKey: 'locations', parentLabel: 'Locations' },
  { key: 'device_types', label: 'Device Types', hasParent: false, parentKey: null, parentLabel: null },
];

// หมวดพิเศษ: ตารางสิทธิ์ตามบทบาท (แสดงเฉพาะผู้ที่มี roles.manage)
const PERMISSIONS_SECTION = { key: 'permissions', label: 'สิทธิ์ตามบทบาท', hasParent: false, parentKey: null, parentLabel: null, isPermissions: true };

// หมวดพิเศษ: เคสที่ถูกลบ (soft delete) แสดงเฉพาะผู้มี master.delete (admin)
const DELETED_SECTION = { key: 'deleted_tickets', label: 'เคสที่ถูกลบ', hasParent: false, parentKey: null, parentLabel: null, isDeletedTickets: true };

// วันที่แบบไทย; ถ้าแปลงไม่ได้คืนค่าเดิม
const fmtDateTime = (v) => {
  if (!v) return '-';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('th-TH');
};

function DeletedTicketsPanel() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiCall('GET', '/master/deleted-tickets').then(res => {
      if (!active) return;
      if (res.success) setRows(res.data || []);
      else setError(res.message || 'โหลดไม่สำเร็จ');
    });
    return () => { active = false; };
  }, []);

  return (
    <div className="w-full">
      <div className="flex justify-between items-end mb-5 pb-3 border-b border-line">
        <div>
          <h2 className="text-lg font-bold text-ink">เคสที่ถูกลบ</h2>
          <p className="text-xs text-muted mt-0.5">เคสที่ถูกลบแบบ soft delete (ข้อมูลยังอยู่ในระบบ ไม่ได้ลบถาวร)</p>
        </div>
        <span className="text-xs font-bold text-ink-soft">{rows ? `${rows.length} รายการ` : ''}</span>
      </div>

      {error && <p className="text-sm text-rose-600 font-semibold">{error}</p>}
      {!error && rows === null && <p className="text-sm text-muted">กำลังโหลด...</p>}
      {!error && rows && rows.length === 0 && <p className="text-sm text-muted">ไม่มีเคสที่ถูกลบ</p>}

      {!error && rows && rows.length > 0 && (
        <div className="overflow-x-auto bg-white border border-line rounded-lg shadow-soft">
          <table className="w-full text-left text-xs">
            <thead className="bg-paper text-ink-soft font-bold border-b border-line">
              <tr>
                <th className="px-4 py-3">เลขเคส</th>
                <th className="px-4 py-3">หัวข้อ</th>
                <th className="px-4 py-3">ประเภท</th>
                <th className="px-4 py-3">สถานะก่อนลบ</th>
                <th className="px-4 py-3">ผู้แจ้ง</th>
                <th className="px-4 py-3">Cost Center</th>
                <th className="px-4 py-3">วันที่เปิด</th>
                <th className="px-4 py-3">ลบเมื่อ</th>
                <th className="px-4 py-3">ลบโดย</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(r => (
                <tr key={r.id} className="hover:bg-paper">
                  <td className="px-4 py-3 font-mono font-bold text-ink">{r.req_id}</td>
                  <td className="px-4 py-3 text-ink">{r.project_name}</td>
                  <td className="px-4 py-3 text-ink-soft">{r.problem_type_name || '-'}</td>
                  <td className="px-4 py-3 text-ink-soft">{r.status}</td>
                  <td className="px-4 py-3 text-ink-soft">{r.requester_name || r.empCode_created || '-'}</td>
                  <td className="px-4 py-3 text-ink-soft">{r.cost_center || '-'}</td>
                  <td className="px-4 py-3 text-ink-soft">{fmtDateTime(r.created_at)}</td>
                  <td className="px-4 py-3 text-ink-soft">{fmtDateTime(r.deleted_at)}</td>
                  <td className="px-4 py-3 text-ink-soft">{r.deleted_by_name || r.deleted_by || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const token = () => localStorage.getItem('authToken');

async function apiCall(method, path, body) {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { /* ไม่มี body เช่น 404/401/403 */ }
    if (!res.ok) return { success: false, message: json?.message || `HTTP ${res.status}` };
    return json ?? { success: false, message: 'Empty response' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export default function MasterDataPage() {
  const { user, logout, can } = useAuth();
  const canPerms = can('roles.manage');
  const canDeletedTickets = can('master.delete');
  const navigate = useNavigate();
  const isITStaff = ['admin', 'it_staff'].includes(user?.role);
  const hasPerm = (code) => Array.isArray(user?.permissions) && user.permissions.includes(code);
  const canMaster = hasPerm('master.view');
  const canCreate = hasPerm('master.create');
  const canEdit = hasPerm('master.edit');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [data, setData] = useState({});
  const [activeSection, setActiveSection] = useState('problem_types');
  const [editItem, setEditItem] = useState(null);
  const [addForm, setAddForm] = useState({ name: '', icon: '', parent_id: '' });
  const [showAdd, setShowAdd] = useState(false);
  const [notification, setNotification] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [expandedParents, setExpandedParents] = useState({});
  const [inlineAddParentId, setInlineAddParentId] = useState(null);
  const [inlineSubName, setInlineSubName] = useState('');
  const [isAddingSub, setIsAddingSub] = useState(false);
  const [drag, setDrag] = useState(null);     // { id, group }
  const [overId, setOverId] = useState(null);

  useEffect(() => {
    if (!canMaster) { navigate('/'); return; }
    fetchAll();
  }, [canMaster]);

  const fetchAll = async () => {
    const res = await apiCall('GET', '/master/all?includeInactive=true');
    if (res.success) {
      setData({
        problem_types: res.data.problemTypes,
        problem_subtypes: res.data.problemSubtypes,
        locations: res.data.locations,
        sub_locations: res.data.subLocations,
        device_types: res.data.deviceTypes,
      });
    }
  };

  const notifyTimerRef = useRef(null);
  const notify = (msg, type = 'success') => {
    setNotification({ message: msg, type });
    clearTimeout(notifyTimerRef.current);
    notifyTimerRef.current = setTimeout(() => setNotification(null), 3000);
  };

  const section = SECTIONS.find(s => s.key === activeSection)
    || (activeSection === DELETED_SECTION.key && canDeletedTickets ? DELETED_SECTION : null)
    || PERMISSIONS_SECTION;
  const items = data[activeSection] || [];
  const parentItems = section.hasParent ? (data[section.parentKey] || []) : [];

  const handleAdd = async () => {
    if (!addForm.name.trim()) return;
    const payload = { name: addForm.name, icon: addForm.icon };
    if (section.hasParent) payload.parent_id = parseInt(addForm.parent_id);
    const res = await apiCall('POST', `/master/${activeSection}`, payload);
    if (res.success) { notify('เพิ่มรายการสำเร็จ'); fetchAll(); setAddForm({ name: '', icon: '', parent_id: '' }); setShowAdd(false); }
    else notify(res.message || 'เกิดข้อผิดพลาด', 'error');
  };

  const handleAddSub = async (parentId) => {
    const name = inlineSubName.trim();
    if (!name || isAddingSub) return;
    setIsAddingSub(true);
    const res = await apiCall('POST', `/master/${activeSection}`, { name, icon: '', parent_id: parentId });
    if (res.success) {
      notify('เพิ่มรายการย่อยสำเร็จ');
      await fetchAll();
      setInlineSubName('');
    } else {
      notify(res.message || 'เกิดข้อผิดพลาด', 'error');
    }
    setIsAddingSub(false);
  };

  const handleEdit = async () => {
    if (!editItem?.name?.trim()) return;
    const res = await apiCall('PUT', `/master/${activeSection}/${editItem.id}`, { name: editItem.name, icon: editItem.icon });
    if (res.success) { notify('อัปเดตข้อมูลสำเร็จ'); fetchAll(); setEditItem(null); }
    else notify(res.message || 'เกิดข้อผิดพลาด', 'error');
  };

  // เปิด/ปิดการใช้งานรายการ (ไม่ลบ ข้อมูลเดิมยังอยู่และเปิดกลับได้)
  const handleToggle = async (item) => {
    const nextActive = !item.is_active;
    const res = await apiCall('PUT', `/master/${activeSection}/${item.id}`, { is_active: nextActive });
    if (res.success) { notify(nextActive ? 'เปิดใช้งานรายการแล้ว' : 'ปิดใช้งานรายการแล้ว'); fetchAll(); }
    else notify(res.message || 'เกิดข้อผิดพลาด', 'error');
  };

  const handleDelete = (id) => setPendingDeleteId(id);

  const confirmDelete = async () => {
    if (pendingDeleteId == null || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await apiCall('DELETE', `/master/${activeSection}/${pendingDeleteId}`);
      if (res.success) { notify('ลบรายการสำเร็จ'); fetchAll(); }
      else notify(res.message || 'เกิดข้อผิดพลาด', 'error');
    } finally {
      setPendingDeleteId(null);
      setIsDeleting(false);
    }
  };

  // ย้าย fromId ไปตำแหน่งของ toId ภายในกลุ่มเดียวกัน
  const handleReorder = async (groupItems, fromId, toId) => {
    const ids = groupItems.map(i => i.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);

    // อัปเดตหน้าจอทันที (optimistic)
    setData(d => {
      const list = d[activeSection] || [];
      const byId = new Map(list.map(i => [i.id, i]));
      const inGroup = new Set(ids);
      let k = 0;
      return { ...d, [activeSection]: list.map(i => (inGroup.has(i.id) ? byId.get(ids[k++]) : i)) };
    });

    const res = await apiCall('PUT', `/master/${activeSection}/reorder`, { ids });
    if (!res.success) {
      notify(res.message || 'จัดเรียงไม่สำเร็จ', 'error');
      fetchAll();   // ย้อนกลับเป็นข้อมูลจริงจาก server
    }
  };

  const groupedItems = section.hasParent
    ? parentItems.map(p => ({
      parent: p,
      children: items.filter(i => {
        const f = section.key === 'problem_subtypes' ? 'type_id' : 'location_id';
        return i[f] === p.id;
      })
    }))
    : null;

  const dnd = { drag, setDrag, overId, setOverId, onReorder: handleReorder };

  if (!canMaster) return null;
  return (
    <div className="min-h-screen bg-paper text-ink font-sans flex flex-col md:flex-row overflow-hidden">

      {/* Mobile Navbar */}
      <MobileNavbar user={user} onMenuClick={() => setMobileOpen(true)} />

      {/* Sidebar */}
      <Sidebar user={user} isITStaff={isITStaff} logout={logout} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-[calc(100dvh-56px)] md:h-screen overflow-hidden p-0 md:p-6">
        <div className="bg-white rounded-lg shadow-soft flex flex-col h-full overflow-hidden border border-line relative">

          <ToastNotification
            message={notification?.message}
            type={notification?.type}
            action={notification?.action}
            onDismiss={() => setNotification(null)}
          />

          {/* Header */}
          <header className="dash-rise px-6 py-4 border-b border-line bg-paper flex justify-between items-center z-10 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-slate-200 text-ink-soft flex items-center justify-center border border-slate-300">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-ink tracking-tight">Master Data</h1>
                <p className="text-xs font-semibold text-muted mt-0.5">จัดการตัวเลือกของระบบ</p>
              </div>
            </div>
          </header>

          <div className="flex flex-1 flex-col md:flex-row overflow-hidden">

            {/* Left Nav Menu */}
            <div className="w-full md:w-64 bg-paper border-b md:border-b-0 md:border-r border-line p-2 md:p-4 flex flex-row md:flex-col gap-1 shrink-0 overflow-x-auto md:overflow-y-auto custom-scrollbar">
              <p className="hidden md:block text-xs font-bold text-muted mb-2 px-2">Data Categories</p>
              {[...SECTIONS, ...(canDeletedTickets ? [DELETED_SECTION] : []), ...(canPerms ? [PERMISSIONS_SECTION] : [])].map(s => {
                const isActive = activeSection === s.key;
                return (
                  <button
                    key={s.key}
                    onClick={() => { setActiveSection(s.key); setShowAdd(false); setEditItem(null); setInlineAddParentId(null); setInlineSubName(''); }}
                    className={`group w-auto md:w-full shrink-0 flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${isActive ? 'bg-ink text-white border-ink shadow-sm' : 'bg-white text-ink-soft border-line hover:bg-paper'
                      }`}
                  >
                    <span>{s.label}</span>
                    {!s.isPermissions && !s.isDeletedTickets && (
                    <span className={`text-xs px-2 py-0.5 rounded-lg font-bold ${isActive ? 'bg-blue-700 text-white' : 'bg-paper text-muted'
                      }`}>
                      {(data[s.key] || []).length}
                    </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Main Content */}
            <div className="dash-rise flex-1 overflow-y-auto p-6 bg-paper/50 relative">
              {section.isPermissions ? <PermissionMatrix /> : section.isDeletedTickets ? <DeletedTicketsPanel /> : (
              <div className="w-full">

                <div className="flex justify-between items-end mb-5 pb-3 border-b border-line">
                  <div>
                    <h2 className="text-lg font-bold text-ink">{section.label}</h2>
                    <p className="text-xs text-muted mt-0.5">รายการทั้งหมดในหมวดหมู่นี้</p>
                  </div>
                  <button
                    disabled={!canCreate}
                    title={canCreate ? undefined : 'ไม่มีสิทธิ์เพิ่มรายการ'}
                    onClick={() => { setShowAdd(!showAdd); setAddForm({ name: '', icon: '', parent_id: '' }); }}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-soft ${showAdd
                        ? 'bg-slate-200 text-ink-soft hover:bg-slate-300'
                        : 'btn-brand'
                      }`}
                  >
                    {showAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    {showAdd ? 'ปิดหน้าต่าง' : 'เพิ่มรายการใหม่'}
                  </button>
                </div>

                {/* Add Form */}
                {showAdd && (
                  <div className="bg-white border border-line shadow-soft rounded-lg p-5 mb-6">
                    <h3 className="text-xs font-bold text-ink mb-3">
                      สร้าง {section.label}
                    </h3>
                    <div className="flex flex-wrap gap-3 items-end">
                      {section.hasParent && (
                        <div className="flex flex-col gap-1">
                          <label className="text-xs font-bold text-muted">{section.parentLabel} <span className="text-rose-500">*</span></label>
                          <select
                            value={addForm.parent_id}
                            onChange={e => setAddForm(f => ({ ...f, parent_id: e.target.value }))}
                            className={inputCls + " min-w-[200px]"}
                          >
                            <option value="">-- เลือกรายการหลัก --</option>
                            {parentItems.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </div>
                      )}

                      <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
                        <label className="text-xs font-bold text-muted">ชื่อรายการ <span className="text-rose-500">*</span></label>
                        <input
                          value={addForm.name}
                          onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))}
                          onKeyDown={e => e.key === 'Enter' && handleAdd()}
                          placeholder="ระบุชื่อที่ต้องการเพิ่ม..."
                          className={inputCls}
                        />
                      </div>

                      {!section.hasParent && (
                        <div className="flex flex-col gap-1">
                          <label className="text-xs font-bold text-muted text-center">Icon</label>
                          <input
                            value={addForm.icon}
                            onChange={e => setAddForm(f => ({ ...f, icon: e.target.value }))}
                            placeholder="💻"
                            className={inputCls + " w-16 text-center text-sm"}
                          />
                        </div>
                      )}

                      <button onClick={handleAdd} className="bg-ink text-white px-5 py-2.5 rounded-lg text-xs font-bold hover:bg-ink-soft transition-colors shadow-soft">
                        บันทึกข้อมูล
                      </button>
                    </div>
                  </div>
                )}

                {/* Items List Table */}
                <div className="bg-white rounded-lg border border-line shadow-soft overflow-hidden">

                  {/* Table Header */}
                  <div className="grid grid-cols-12 px-5 py-3 bg-paper border-b border-line text-xs font-bold text-muted">
                    <div className="col-span-1">ID</div>
                    {section.hasParent && <div className="col-span-3">{section.parentLabel}</div>}
                    <div className={section.hasParent ? 'col-span-6' : 'col-span-7'}>Name</div>
                    {!section.hasParent && <div className="col-span-2 text-center">Icon</div>}
                    <div className="col-span-2 text-right">Actions</div>
                  </div>

                  {/* Table Body */}
                  <div className="divide-y divide-slate-100">
                    {section.hasParent ? (
                      groupedItems?.map(({ parent, children }) => (
                        <div key={parent.id} className="group/parent">
                          <div
                            className="flex items-center gap-2 px-5 py-2.5 bg-paper/70 hover:bg-paper transition-colors cursor-pointer border-b border-slate-100"
                            onClick={() => setExpandedParents(p => ({ ...p, [parent.id]: !p[parent.id] }))}
                          >
                            <div className="w-4 h-4 rounded-lg bg-white border border-slate-300 flex items-center justify-center text-muted">
                              {expandedParents[parent.id] ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                            </div>
                            <span className="text-xs font-bold text-ink">{parent.icon} {parent.name}</span>
                            <div className="ml-auto flex items-center gap-2">
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setExpandedParents(p => ({ ...p, [parent.id]: true }));
                                  setInlineAddParentId(current => current === parent.id ? null : parent.id);
                                  setInlineSubName('');
                                }}
                                className="flex items-center gap-1 px-2 py-1 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors"
                              >
                                <Plus className="w-3 h-3" /> เพิ่ม Sub
                              </button>
                              <span className="text-xs font-bold text-muted bg-white px-2 py-0.5 rounded-lg border border-line">{children.length} รายการ</span>
                            </div>
                          </div>

                          <div className={`overflow-hidden transition-all duration-300 ${expandedParents[parent.id] === false ? 'max-h-0' : 'max-h-[2000px]'}`}>
                            {inlineAddParentId === parent.id && (
                              <form
                                onSubmit={e => { e.preventDefault(); handleAddSub(parent.id); }}
                                className="flex items-center gap-2 px-10 py-3 bg-blue-50/50 border-b border-blue-100"
                              >
                                <input
                                  autoFocus
                                  value={inlineSubName}
                                  onChange={e => setInlineSubName(e.target.value)}
                                  placeholder="ชื่อรายการย่อย"
                                  aria-label={`ชื่อรายการย่อยของ ${parent.name}`}
                                  className={inputCls + ' flex-1 min-w-0'}
                                />
                                <button
                                  type="submit"
                                  disabled={!inlineSubName.trim() || isAddingSub}
                                  className="flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-ink hover:bg-ink-soft rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <Check className="w-3.5 h-3.5" /> บันทึก
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setInlineAddParentId(null); setInlineSubName(''); }}
                                  aria-label="ยกเลิกเพิ่มรายการย่อย"
                                  className="p-2 text-muted bg-white border border-slate-300 hover:bg-paper rounded-lg"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            )}
                            {children.length > 0 ? children.map(item => (
                              <ItemRow
                                key={item.id}
                                item={item}
                                section={section}
                                editItem={editItem}
                                setEditItem={setEditItem}
                                handleEdit={handleEdit}
                                handleDelete={handleDelete}
                                handleToggle={handleToggle}
                                canEdit={canEdit}
                                groupKey={`p${parent.id}`}
                                groupItems={children}
                                dnd={dnd}
                                indent
                              />
                            )) : inlineAddParentId !== parent.id ? (
                              <div className="px-12 py-3 text-xs text-muted bg-white">ไม่มีข้อมูลย่อย</div>
                            ) : null}
                          </div>
                        </div>
                      ))
                    ) : (
                      items.map(item => (
                        <ItemRow
                          key={item.id}
                          item={item}
                          section={section}
                          editItem={editItem}
                          setEditItem={setEditItem}
                          handleEdit={handleEdit}
                          handleDelete={handleDelete}
                          handleToggle={handleToggle}
                          canEdit={canEdit}
                          groupKey="root"
                          groupItems={items}
                          dnd={dnd}
                        />
                      ))
                    )}
                  </div>

                  {/* Empty State */}
                  {items.length === 0 && (
                    <div className="px-5 py-12 text-center text-muted bg-white">
                      <p className="text-xs font-semibold">ยังไม่มีข้อมูลในหมวดหมู่นี้</p>
                    </div>
                  )}
                </div>

              </div>
              )}
            </div>
          </div>
        </div>
      </main>
      <ConfirmModal
        isOpen={pendingDeleteId !== null}
        title="ยืนยันการลบรายการ"
        message="คุณต้องการลบรายการนี้ใช่หรือไม่? ข้อมูลที่เกี่ยวข้องอาจได้รับผลกระทบ"
        confirmLabel="ลบรายการ"
        isLoading={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}

// Sub-component สำหรับแถวข้อมูล (ลากวางเพื่อเรียงลำดับ)
function ItemRow({ item, section, editItem, setEditItem, handleEdit, handleDelete, handleToggle, canEdit, groupKey, groupItems, dnd, indent }) {
  const isActive = item.is_active !== false && item.is_active !== 0;
  const isEditing = editItem?.id === item.id;
  const { drag, setDrag, overId, setOverId, onReorder } = dnd;

  const isDragging = drag?.id === item.id;
  const sameGroup = drag && drag.group === groupKey;
  const showLine = sameGroup && overId === item.id && drag.id !== item.id;
  const fromIdx = sameGroup ? groupItems.findIndex(i => i.id === drag.id) : -1;
  const myIdx = groupItems.findIndex(i => i.id === item.id);
  const lineCls = showLine ? (fromIdx < myIdx ? 'border-b-2 border-b-blue-500' : 'border-t-2 border-t-blue-500') : '';

  return (
    <div
      draggable={!isEditing}
      onDragStart={e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(item.id));
        setDrag({ id: item.id, group: groupKey });
      }}
      onDragOver={e => {
        if (!sameGroup) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (overId !== item.id) setOverId(item.id);
      }}
      onDrop={e => {
        e.preventDefault();
        if (sameGroup) onReorder(groupItems, drag.id, item.id);
        setDrag(null);
        setOverId(null);
      }}
      onDragEnd={() => { setDrag(null); setOverId(null); }}
      className={`group flex grid grid-cols-12 px-5 py-2.5 items-center bg-white hover:bg-paper transition-colors ${indent ? 'pl-10 bg-paper/20' : ''} ${isDragging ? 'opacity-40' : ''} ${!isActive && !isEditing ? 'bg-slate-50 text-muted' : ''} ${lineCls}`}
    >
      <div className="col-span-1 flex items-center gap-1 text-xs font-mono text-muted">
        <GripVertical
          className={`w-3.5 h-3.5 shrink-0 ${isEditing ? 'text-slate-200' : 'text-muted cursor-grab active:cursor-grabbing'}`}
          title="ลากเพื่อเรียงลำดับ"
        />
        #{item.id}
      </div>

      {section.hasParent && <div className="col-span-3" />}

      <div className={section.hasParent ? 'col-span-6' : 'col-span-7'}>
        {isEditing ? (
          <input
            value={editItem.name}
            onChange={e => setEditItem(ei => ({ ...ei, name: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && handleEdit()}
            className="border border-ink rounded-lg px-2.5 py-1 text-xs font-semibold text-ink focus:outline-none w-full"
            autoFocus
          />
        ) : (
          <span className={`text-xs font-semibold ${isActive ? 'text-ink' : 'text-muted line-through'}`}>{item.name}</span>
        )}
        {!isActive && !isEditing && (
          <span className="ml-2 align-middle text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-lg no-underline">ปิดใช้งาน</span>
        )}
      </div>

      {!section.hasParent && (
        <div className="col-span-2 text-center">
          {isEditing ? (
            <input
              value={editItem.icon || ''}
              onChange={e => setEditItem(ei => ({ ...ei, icon: e.target.value }))}
              className="border border-ink rounded-lg px-2 py-1 text-xs focus:outline-none w-12 text-center mx-auto"
            />
          ) : (
            <span className="text-base bg-paper w-8 h-8 inline-flex items-center justify-center rounded-lg border border-line">{item.icon || '—'}</span>
          )}
        </div>
      )}

      <div className="col-span-2 flex justify-end gap-1.5">
        {isEditing ? (
          <>
            <button onClick={handleEdit} className="p-2 bg-emerald-100 text-emerald-700 rounded-lg hover:bg-emerald-200 transition-colors"><Check className="w-3.5 h-3.5" /></button>
            <button onClick={() => setEditItem(null)} className="p-2 bg-paper text-ink-soft rounded-lg hover:bg-slate-200 transition-colors"><X className="w-3.5 h-3.5" /></button>
          </>
        ) : (
          <div className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity flex gap-1.5">
            <button
              type="button"
              disabled={myIdx === 0 || !canEdit}
              onClick={() => onReorder(groupItems, item.id, groupItems[myIdx - 1].id)}
              aria-label={`ย้าย ${item.name} ขึ้น`}
              className="p-2 text-muted bg-white border border-line hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={myIdx === groupItems.length - 1 || !canEdit}
              onClick={() => onReorder(groupItems, item.id, groupItems[myIdx + 1].id)}
              aria-label={`ย้าย ${item.name} ลง`}
              className="p-2 text-muted bg-white border border-line hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => handleToggle(item)}
              title={canEdit ? (isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน') : 'ไม่มีสิทธิ์แก้ไข'}
              aria-label={`${isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} ${item.name}`}
              className={`p-1.5 bg-white border border-line rounded-lg transition-colors ${isActive ? 'text-muted hover:text-amber-600 hover:bg-amber-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
            >
              {isActive ? <PowerOff className="w-3 h-3" /> : <Power className="w-3 h-3" />}
            </button>
            <button disabled={!canEdit} onClick={() => setEditItem({ ...item })} className="p-2 text-muted bg-white border border-line hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Styling ตัวช่วยสำหรับ Input
const inputCls = "w-full bg-surface border border-line rounded-lg p-2 text-xs font-semibold text-ink placeholder:text-muted focus:border-ink focus:ring-4 focus:ring-ink/10 outline-none transition-all";