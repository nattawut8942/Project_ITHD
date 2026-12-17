import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { ticketAPI } from '../utils/apiClient';
import { format } from 'date-fns';
import * as signalR from '@microsoft/signalr';
import Sidebar from '../components/Sidebar';
import {
  Upload, Search, Filter, Plus, Clock, CheckCircle,
  AlertCircle, X, MessageSquare, Monitor, FileText,
  User, LayoutDashboard, Settings, MapPin, LoaderCircle, Loader,
  Paperclip, Wrench, Laptop, Briefcase, Calendar, Info,
  ChevronRight, ArrowRight, Grid, List, AlertTriangle, Ticket,
  Inbox, Sparkles, Zap, Flame, UserPlus, ChevronDown, Minus
} from 'lucide-react';
import EmployeeAvatar from '../components/EmployeeAvatar';
import { createPortal } from 'react-dom';
import { getDeviceTypeColor, getColorGradient, getRequestTypeIcon, formatDateShort, formatThaiDateTime, getStatusStyle, getStatusLabel as displayStatusLabel, getPriorityLabel } from '../utils/styleHelpers';

// ไอคอนความเร่งด่วน ใช้ชุดเดียวกับตัวเลือกในฟอร์มแจ้งปัญหา
const PRIORITY_ICONS = { Normal: Clock, Medium: Zap, High: Flame, Critical: AlertTriangle };
const renderPriorityIcon = (priority) => {
  const Icon = PRIORITY_ICONS[priority];
  return Icon ? <Icon className="w-3 h-3" aria-hidden="true" /> : null;
};
import StatusBadge from '../components/StatusBadge';
import Sparkline from '../components/Sparkline';
import { SkeletonRows } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import SavedViews from '../components/SavedViews';
import CountUp from '../components/CountUp';
import Confetti from '../components/Confetti';
import { exportTicketsCsv } from '../utils/exportCsv';
import { spotlightProps } from '../utils/effects';
import { dailyCounts } from '../utils/trends';
import { playChime, isSoundOn, setSoundOn } from '../utils/notify';
import { Volume2, VolumeX, BookOpen } from 'lucide-react';
import OpenTicketModal from '../components/OpenTicketModal';
import TicketDetailModal from '../components/TicketDetailModal';
import ConfirmModal from '../components/ConfirmModal';
import ToastNotification from '../components/ToastNotification';
import MobileNavbar from '../components/MobileNavbar';
import { API_BASE } from '../config/api';

// ✅ Safety checklist ที่ IT ต้องเลือกผลก่อนปิดเคส (ต้องตอบครบทั้ง 3 ข้อ)
const SAFETY_CHECK_ITEMS = [
  { key: 'plug', label: 'ปลั๊กไฟ', hint: 'ปลั๊ก/เต้ารับไม่ชำรุด เสียบแน่น ไม่มีรอยไหม้' },
  { key: 'cable', label: 'สายไฟ', hint: 'สายไฟไม่ชำรุด ไม่มีรอยฉีกขาด จัดเก็บเรียบร้อย' },
  { key: 'area', label: 'พื้นที่ปฏิบัติงาน', hint: 'เก็บอุปกรณ์/เครื่องมือ พื้นที่สะอาดปลอดภัย' },
];
// ค่าที่เลือกได้ของแต่ละข้อ (value ต้องตรงกับที่ backend รับ)
const SAFETY_OPTIONS = [
  { value: 'ok', label: 'OK', active: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'not_ok', label: 'ไม่ OK', active: 'bg-rose-600 text-white border-rose-600' },
  { value: 'na', label: 'ไม่เกี่ยวข้อง', active: 'bg-slate-500 text-white border-slate-500' },
];
const SAFETY_VALUE_TEXT = { ok: 'OK', not_ok: 'ไม่ OK', na: 'ไม่เกี่ยวข้อง' };
import { useLocation, useNavigate } from 'react-router-dom';

// Unique id per stock line so each asset (and each consumable line) can be removed or retried on its own
const newLineId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const STOCK_HOST = 'http://dciweb.dci.daikin.co.jp:3002';

const Chip = ({ label, onRemove }) => (
  <span className="flex items-center gap-1.5 bg-paper text-ink-soft border border-line px-2 py-1 rounded-lg text-xs font-semibold">
    {label}
    <button onClick={onRemove} className="text-muted hover:text-rose-500 transition-colors">×</button>
  </span>
);

export default function ITServiceDesk() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isStaffRole = ['admin', 'it_staff'].includes(user?.role);
  // ผู้ที่ไม่ใช่ IT เห็นเฉพาะเคสของตัวเอง (ทั้งหน้าเว็บและ API)
  const currentView = isStaffRole ? (new URLSearchParams(location.search).get('view') || 'all') : 'mine';

  const [requests, setRequests] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [commentModalOpen, setCommentModalOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentMode, setCommentMode] = useState('comment');
  const [pendingAction, setPendingAction] = useState(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [liveStatus, setLiveStatus] = useState('connecting');

  const [filterStatus, setFilterStatus] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterSubtype, setFilterSubtype] = useState('');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [showFilter, setShowFilter] = useState(false);

  const [sortField, setSortField] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 15;

  const [rootCause, setRootCause] = useState('');
  const [solution, setSolution] = useState('');
  // Safety checklist - ต้องติ๊กครบทั้ง 3 ข้อก่อนปิดเคส
  // แต่ละข้อเก็บค่า 'ok' | 'not_ok' | 'na' หรือ null ถ้ายังไม่ได้เลือก
  const [safetyChecks, setSafetyChecks] = useState({ plug: null, cable: null, area: null });
  const allSafetyChecked = SAFETY_CHECK_ITEMS.every(i => safetyChecks[i.key] != null);

  // ผู้ช่วยในเคส: เลือกตอนปิดเคส และเพิ่มให้ก่อนปิดเคส (หลังปิดแล้วเพิ่มไม่ได้)
  const [itStaffOptions, setItStaffOptions] = useState([]);
  const [closeHelpers, setCloseHelpers] = useState([]); // empCode[]
  const [helperOpen, setHelperOpen] = useState(false);
  const [helperQuery, setHelperQuery] = useState('');
  const [confettiKey, setConfettiKey] = useState(0); // เพิ่มค่าทุกครั้งที่ปิดเคสสำเร็จ เพื่อเล่นละอองสี 1 ครั้ง
  const [showConfetti, setShowConfetti] = useState(false);
  useEffect(() => { if (confettiKey > 0) setShowConfetti(true); }, [confettiKey]);
  // dropdown ของผู้ช่วยแสดงผ่าน portal ที่ <body> จึงลอยอยู่เหนือ modal และไม่ดันเลย์เอาต์
  const helperBtnRef = useRef(null);
  const helperPanelRef = useRef(null);
  const [helperPos, setHelperPos] = useState(null);
  const measureHelper = () => {
    const r = helperBtnRef.current?.getBoundingClientRect();
    // popover เปิดทางด้านขวาของปุ่ม (ชิดขอบบนของปุ่ม, ไม่ให้ล้นจอด้านล่าง)
    if (r) setHelperPos({ top: Math.max(8, Math.min(r.top, window.innerHeight - 280)), left: r.right + 8, width: 340 });
  };
  useEffect(() => {
    if (!helperOpen) { setHelperQuery(''); return; }
    measureHelper();
    const onDown = (e) => {
      if (helperBtnRef.current?.contains(e.target) || helperPanelRef.current?.contains(e.target)) return;
      setHelperOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setHelperOpen(false); };
    window.addEventListener('scroll', measureHelper, true);
    window.addEventListener('resize', measureHelper);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', measureHelper, true);
      window.removeEventListener('resize', measureHelper);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [helperOpen]);
  const helperCandidates = itStaffOptions.filter(s => s.empCode !== selectedTicket?.empCode_assigned && !selectedTicket?.helpers?.some(h => h.empCode === s.empCode));
  // ค้นหาตามชื่อหรือรหัสพนักงาน
  const helperShown = helperCandidates.filter(s => {
    const q = helperQuery.trim().toLowerCase();
    return !q || String(s.name || '').toLowerCase().includes(q) || String(s.empCode || '').toLowerCase().includes(q);
  });
  useEffect(() => {
    if (!(commentModalOpen && commentMode === 'close') || itStaffOptions.length > 0) return;
    fetch(`${API_BASE}/master/it-staff`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }
    })
      .then(r => r.json())
      .then(d => { if (d.success) setItStaffOptions(d.data); })
      .catch(console.error);
  }, [commentModalOpen, commentMode, itStaffOptions.length]);

  // Optional photos attached when closing a ticket (max 3, images only, 5MB each)
  const CLOSING_MAX_PHOTOS = 3;
  const CLOSING_MAX_BYTES = 5 * 1024 * 1024;
  const [closingFiles, setClosingFiles] = useState([]);
  const [closingDragActive, setClosingDragActive] = useState(false);
  const [closingMessage, setClosingMessage] = useState('');
  const closingPreviews = useMemo(() => closingFiles.map(f => URL.createObjectURL(f)), [closingFiles]);
  useEffect(() => () => closingPreviews.forEach(u => URL.revokeObjectURL(u)), [closingPreviews]);

  const addClosingFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    const images = incoming.filter(f => f.type?.startsWith('image/'));
    const notImage = incoming.length - images.length;
    const sized = images.filter(f => f.size <= CLOSING_MAX_BYTES);
    const tooBig = images.length - sized.length;
    const room = Math.max(CLOSING_MAX_PHOTOS - closingFiles.length, 0);
    const accepted = sized.slice(0, room).map((f, i) =>
      f.name ? f : new File([f], `pasted-${Date.now()}-${i}.png`, { type: f.type })
    );
    const overflow = sized.length - accepted.length;
    if (accepted.length) setClosingFiles(prev => [...prev, ...accepted]);
    const messages = [];
    if (notImage) messages.push(`ไม่รองรับไฟล์ ${notImage} รายการ`);
    if (tooBig) messages.push(`ไฟล์เกิน 5MB จำนวน ${tooBig} รายการ`);
    if (overflow > 0) messages.push(`แนบได้สูงสุด ${CLOSING_MAX_PHOTOS} รูป`);
    setClosingMessage(messages.join(' · '));
  };

  // Paste an image anywhere on the close dialog (text paste still works normally)
  const handleClosingPaste = (e) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter(item => item.kind === 'file')
      .map(item => item.getAsFile())
      .filter(Boolean);
    if (files.length) {
      e.preventDefault();
      addClosingFiles(files);
    }
  };
  const [holdReason, setHoldReason] = useState('');
  const [expectedAt, setExpectedAt] = useState('');

  const [ticketHistory, setTicketHistory] = useState([]);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  const [mobileOpen, setMobileOpen] = useState(false);

  const [layoutMode, setLayoutMode] = useState('list');

  const [formData, setFormData] = useState({
    requestType: 'Hardware Setup', projectName: '', targetDate: '', deviceType: 'Notebook (Windows)', deviceCount: 1, location: '', priority: 'Normal', requirements: ''
  });

  const isITStaff = ['admin', 'it_staff'].includes(user?.role);

  const formatElapsedTime = (start, end, holdAt = null, resumedAt = null) => {
    if (!start || !end) return '-';
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return '-';
    let diffMs = endDate - startDate;
    if (diffMs <= 0) return '-';
    if (holdAt && resumedAt) {
      const holdMs = new Date(resumedAt) - new Date(holdAt);
      if (holdMs > 0) diffMs -= holdMs;
    }
    const totalMinutes = Math.floor(diffMs / 60000);
    if (totalMinutes <= 0) return '0 นาที';
    if (totalMinutes >= 60) {
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      return `${hours}.${String(minutes).padStart(2, '0')} ชั่วโมง`;
    }
    return `${totalMinutes} นาที`;
  };

  const getElapsedStyle = (start, end, holdAt = null, resumedAt = null) => {
    if (!start || !end) return 'text-emerald-600 font-semibold';
    let diffMs = new Date(end) - new Date(start);
    if (holdAt && resumedAt) {
      const holdMs = new Date(resumedAt) - new Date(holdAt);
      if (holdMs > 0) diffMs -= holdMs;
    }
    const minutes = Math.floor(diffMs / 60000);
    if (minutes <= 30) return 'text-emerald-600 font-semibold';
    if (minutes <= 60) return 'text-amber-600 font-semibold';
    if (minutes >= 60) return 'text-red-600 font-semibold';
    return 'text-rose-600 font-semibold';
  };

  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const historyStartDateRef = useRef('');
  const historyEndDateRef = useRef('');
  useEffect(() => { historyStartDateRef.current = historyStartDate; }, [historyStartDate]);
  useEffect(() => { historyEndDateRef.current = historyEndDate; }, [historyEndDate]);

  const fetchRequests = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (historyStartDateRef.current) params.startDate = historyStartDateRef.current;
      if (historyEndDateRef.current) params.endDate = historyEndDateRef.current;
      const response = await ticketAPI.getTickets(params);
      const tickets = response.data.data || response.data;
      setRequests(Array.isArray(tickets) ? tickets : []);
      setLastSyncedAt(new Date());
    } catch (error) {
      console.error('Fetch error:', error);
      showNotification('โหลดรายการเคสจากฐานข้อมูลไม่สำเร็จ', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const isFirstHistoryRender = useRef(true);
  useEffect(() => {
    if (isFirstHistoryRender.current) {
      isFirstHistoryRender.current = false;
      return;
    }
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyStartDate, historyEndDate]);

  useEffect(() => {
    fetchRequests();

    const hubUrl = API_BASE.replace('/api', '') + '/hubs/tickets';
    const token = localStorage.getItem('authToken');

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: () => token })
      .withAutomaticReconnect()
      .build();

    connection.onreconnecting(() => setLiveStatus('connecting'));
    connection.onreconnected(() => setLiveStatus('online'));
    connection.onclose(() => setLiveStatus('offline'));

    connection.on('TicketsUpdated', () => {
      fetchRequests();
    });

    connection.start()
      .then(() => setLiveStatus('online'))
      .catch(err => {
        setLiveStatus('offline');
        console.error('SignalR connect error:', err);
      });

    return () => { connection.stop(); };
  }, []);

  useEffect(() => {
    if (selectedTicket) fetchTicketHistory(selectedTicket.id);
    else { setTicketHistory([]); setCommentText(''); }
  }, [selectedTicket]);

  useEffect(() => {
    if (!location.state?.openModal) return;
    setIsModalOpen(true);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state?.openModal, navigate]);

  const fetchTicketHistory = async (id) => {
    try {
      const response = await ticketAPI.getTicketHistory(id);
      setTicketHistory(response.data.data || []);
    } catch (error) { console.error('Failed to fetch history:', error); }
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || !selectedTicket) return;
    setIsSubmittingComment(true);
    try {
      await ticketAPI.addTicketComment(selectedTicket.id, commentText);
      setCommentText('');
      fetchTicketHistory(selectedTicket.id);
      showNotification('เพิ่มความคิดเห็นเรียบร้อย', 'success');
    } catch (error) {
      showNotification('เพิ่มความคิดเห็นไม่สำเร็จ', 'error');
    } finally { setIsSubmittingComment(false); }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.projectName || !formData.location) {
      showNotification('กรุณากรอกข้อมูลที่จำเป็นให้ครบ', 'error');
      return;
    }
    try {
      const ticketPayload = {
        requestType: formData.requestType,    // จาก request_type
        projectName: formData.projectName,    // จาก project_name
        deviceType: formData.deviceType,      // จาก device_type
        deviceCount: parseInt(formData.deviceCount, 10) || 1, // จาก device_count
        location: formData.location,
        priority: formData.priority,
        targetDate: formData.targetDate || new Date().toISOString().split('T')[0], // จาก target_date
        notes: formData.requirements
      };
      await ticketAPI.createTicket(ticketPayload);
      showNotification('ส่งคำขอเรียบร้อยแล้ว', 'success');
      setIsModalOpen(false);
      setFormData({ requestType: 'Hardware Setup', projectName: '', targetDate: '', deviceType: 'Notebook (Windows)', deviceCount: 1, location: '', priority: 'Normal', requirements: '' });
      fetchRequests();
    } catch (error) {
      showNotification('ส่งคำขอไม่สำเร็จ', 'error');
    }
  };

  const notifyTimerRef = useRef(null);
  // action (ไม่บังคับ) = { label, onClick } แสดงปุ่มในแจ้งเตือน และแจ้งเตือนจะค้างนานขึ้นเพื่อให้กดทัน
  const showNotification = (message, type, action) => {
    setNotification({ message, type, action });
    // ยกเลิกตัวจับเวลาเดิม ไม่ให้แจ้งเตือนเก่าไปซ่อนแจ้งเตือนใหม่ก่อนเวลา
    clearTimeout(notifyTimerRef.current);
    notifyTimerRef.current = setTimeout(() => setNotification(null), action ? 6000 : 3000);
  };

  // แจ้งเตือนสด: เคสใหม่ (สำหรับ IT) และเคสที่มอบหมายให้ตัวเอง
  const seenRequestsRef = useRef(null);
  const [soundOn, setSoundOnState] = useState(isSoundOn);
  useEffect(() => {
    if (isLoading) return;
    const prev = seenRequestsRef.current;
    const current = new Map(requests.map(r => [r.id, r]));
    seenRequestsRef.current = current;
    if (!prev) return; // รอบแรกหลังโหลดเสร็จ ไม่แจ้งเตือนเคสที่มีอยู่แล้ว

    let message = null;
    requests.forEach(r => {
      const before = prev.get(r.id);
      if (!before && isStaffRole && r.status === 'Open' && !message) {
        message = `มีเคสใหม่ ${r.req_id}: ${r.project_name || ''}`;
      }
      if (before && before.empCode_assigned !== user?.empcode && r.empCode_assigned === user?.empcode && !message) {
        message = `มีคนมอบหมายเคส ${r.req_id} ให้คุณ`;
      }
    });
    if (message) {
      showNotification(message, 'info');
      playChime();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, isLoading]);

  const openConfirm = ({ title, message, confirmLabel = 'Confirm', onConfirm }) => {
    setPendingAction({ title, message, confirmLabel, onConfirm });
  };

  const closeConfirm = () => setPendingAction(null);
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const isProcessingRef = useRef(false);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);
  const isSubmittingRef = useRef(false);

  const [selectedStockItems, setSelectedStockItems] = useState([]);
  const [assetPickerProduct, setAssetPickerProduct] = useState(null);
  const [assetSerialInput, setAssetSerialInput] = useState('');
  const [assetCodeInput, setAssetCodeInput] = useState('');

  const [stockPickerOpen, setStockPickerOpen] = useState(false);
  const [stockPickerStep, setStockPickerStep] = useState('type');
  const [stockDeviceTypes, setStockDeviceTypes] = useState([]);
  const [isLoadingDeviceTypes, setIsLoadingDeviceTypes] = useState(false);
  const [selectedDeviceType, setSelectedDeviceType] = useState(null);
  const [stockProductsForType, setStockProductsForType] = useState([]);
  const [isLoadingStockProducts, setIsLoadingStockProducts] = useState(false);
  const [productSearchInModal, setProductSearchInModal] = useState('');
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [globalSearchResults, setGlobalSearchResults] = useState([]);
  const [isSearchingGlobal, setIsSearchingGlobal] = useState(false);
  const globalSearchTimer = useRef(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const searchAllProducts = (query) => {
    setGlobalSearchQuery(query);
    if (globalSearchTimer.current) clearTimeout(globalSearchTimer.current);
    if (!query.trim()) { setGlobalSearchResults([]); return; }
    globalSearchTimer.current = setTimeout(async () => {
      setIsSearchingGlobal(true);
      try {
        const res = await ticketAPI.searchStockProducts(query.trim());
        setGlobalSearchResults(res.data.data || []);
      } catch (err) {
        console.error('Global stock search failed:', err);
      } finally {
        setIsSearchingGlobal(false);
      }
    }, 300);
  };

  const openStockPicker = async () => {
    setStockPickerOpen(true);
    setStockPickerStep('type');
    setProductSearchInModal('');
    setGlobalSearchQuery('');
    setGlobalSearchResults([]);
    if (stockDeviceTypes.length === 0) {
      setIsLoadingDeviceTypes(true);
      try {
        const res = await ticketAPI.getStockDeviceTypes();
        setStockDeviceTypes(res.data.data || []);
      } catch (err) {
        console.error('Failed to load device types:', err);
        showNotification('โหลดประเภทอุปกรณ์ไม่สำเร็จ', 'error');
      } finally {
        setIsLoadingDeviceTypes(false);
      }
    }
  };

  const closeStockPicker = () => {
    setStockPickerOpen(false);
    setStockPickerStep('type');
    setSelectedDeviceType(null);
    setStockProductsForType([]);
    setProductSearchInModal('');
    setGlobalSearchQuery('');
    setGlobalSearchResults([]);
  };

  const selectDeviceType = async (type) => {
    setSelectedDeviceType(type);
    setStockPickerStep('products');
    setIsLoadingStockProducts(true);
    try {
      const res = await ticketAPI.searchStockProducts(undefined, type.TypeId);
      setStockProductsForType(res.data.data || []);
    } catch (err) {
      console.error('Failed to load products:', err);
      showNotification('โหลดรายการอุปกรณ์ไม่สำเร็จ', 'error');
    } finally {
      setIsLoadingStockProducts(false);
    }
  };

  const backToTypeSelection = () => {
    setStockPickerStep('type');
    setSelectedDeviceType(null);
    setStockProductsForType([]);
    setProductSearchInModal('');
  };

  const visibleStockProducts = productSearchInModal.trim()
    ? stockProductsForType.filter(p => p.ProductName?.toLowerCase().includes(productSearchInModal.trim().toLowerCase()))
    : stockProductsForType;

  const addStockItem = (product) => {
    if (product.DeviceType === 'Asset') {
      setAssetPickerProduct(product);
      setAssetSerialInput('');
      setAssetCodeInput('');
      return;
    }
    // Consumables merge by product; each Asset is its own line (one S/N each).
    setSelectedStockItems(prev => {
      const existing = prev.find(i => i.productId === product.ProductID && i.deviceType !== 'Asset');
      if (existing) {
        return prev.map(i => i.lineId === existing.lineId ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { lineId: newLineId(), productId: product.ProductID, productName: product.ProductName, qty: 1, deviceType: product.DeviceType }];
    });
    showNotification(`เพิ่ม ${product.ProductName} แล้ว`, 'success');
  };

  const confirmAddAssetItem = () => {
    if (!assetSerialInput.trim() || !assetCodeInput.trim()) return;
    const serial = assetSerialInput.trim();
    const code = assetCodeInput.trim();
    if (selectedStockItems.some(i => i.deviceType === 'Asset' && (i.serialNumber === serial || i.fixedAssetCode === code))) {
      showNotification('S/N หรือรหัสทรัพย์สินนี้ถูกเพิ่มในเคสนี้แล้ว', 'error');
      return;
    }
    setSelectedStockItems(prev => [...prev, {
      lineId: newLineId(),
      productId: assetPickerProduct.ProductID,
      productName: assetPickerProduct.ProductName,
      qty: 1,
      deviceType: 'Asset',
      serialNumber: serial,
      fixedAssetCode: code
    }]);
    setAssetPickerProduct(null); setAssetSerialInput(''); setAssetCodeInput('');
  };

  const updateStockItemQty = (lineId, qty) => {
    setSelectedStockItems(prev => prev.map(i => i.lineId === lineId ? { ...i, qty: Math.max(1, qty) } : i));
  };

  const removeStockItem = (lineId) => {
    setSelectedStockItems(prev => prev.filter(i => i.lineId !== lineId));
  };

  // How many of a product are already in this close (assets count each unit)
  const addedCountFor = (productId) =>
    selectedStockItems.filter(i => i.productId === productId).reduce((sum, i) => sum + i.qty, 0);

  const executePendingAction = async () => {
    if (!pendingAction?.onConfirm || isProcessingRef.current) return;
    isProcessingRef.current = true;
    setIsProcessingAction(true);
    try { await pendingAction.onConfirm(); }
    catch (error) { showNotification('ไม่สามารถดำเนินการได้', 'error'); }
    finally {
      isProcessingRef.current = false;
      setIsProcessingAction(false);
      closeConfirm();
    }
  };

  const fetchTicketDetails = async (ticketId) => {
    setIsDetailLoading(true);
    try {
      const response = await ticketAPI.getTicket(ticketId);
      setSelectedTicket(response.data.data || response.data);
    } catch (error) {
      showNotification('โหลดรายละเอียดเคสไม่สำเร็จ', 'error');
    } finally { setIsDetailLoading(false); }
  };

  useEffect(() => {
    const ticketIdFromUrl = new URLSearchParams(location.search).get('ticket');
    if (!ticketIdFromUrl) return;
    fetchTicketDetails(ticketIdFromUrl);
    const params = new URLSearchParams(location.search);
    params.delete('ticket');
    navigate({ search: params.toString() }, { replace: true });
  }, [location.search]);

  useEffect(() => {
    const ticketId = location.state?.ticketId;
    if (!ticketId) return;
    fetchTicketDetails(ticketId);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state?.ticketId, navigate]);

  const handleSaveComment = async () => {
    if (commentMode === 'hold' && !holdReason.trim()) {
      showNotification('กรุณาระบุเหตุผลที่ต้อง Hold', 'error');
      return;
    }
    if (commentMode === 'reject' && !commentText.trim()) {
      showNotification('กรุณาระบุเหตุผลในการปฏิเสธเคส', 'error');
      return;
    }
    if (commentMode === 'close' && !allSafetyChecked) {
      const missing = SAFETY_CHECK_ITEMS.filter(i => !safetyChecks[i.key]).map(i => i.label);
      showNotification(`กรุณาเช็คความปลอดภัยให้ครบก่อนทำงาน (${missing.join(', ')})`, 'error');
      return;
    }

    // ผู้ช่วยที่เลือกไว้: เพิ่มก่อนปิดเคส (ที่ที่เพิ่มสำเร็จจะถูกเอาออกจากรายการ จึงลองใหม่ได้โดยไม่เพิ่มซ้ำ)
    if (commentMode === 'close' && closeHelpers.length > 0) {
      for (const empCode of [...closeHelpers]) {
        try {
          await ticketAPI.addHelper(selectedTicket.id, empCode);
          setCloseHelpers(prev => prev.filter(c => c !== empCode));
        } catch (err) {
          console.error('Add helper before close failed:', err);
          showNotification('เพิ่มผู้ช่วยไม่สำเร็จ ยังไม่ได้ปิดเคส กรุณาลองใหม่', 'error');
          return;
        }
      }
    }

    // Optional closing photos: upload first, then send the URLs with the close request
    let closingImageUrls = [];
    if (commentMode === 'close' && closingFiles.length > 0) {
      try {
        const photoForm = new FormData();
        closingFiles.forEach(f => photoForm.append('files', f));
        const uploadRes = await fetch(`${API_BASE}/upload/ticket-attachment`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
          body: photoForm,
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok || !uploadData.success) throw new Error('upload failed');
        closingImageUrls = uploadData.files.map(f => f.url);
      } catch (err) {
        console.error('Closing photo upload failed:', err);
        showNotification('อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่', 'error');
        return;
      }
    }

    // ✅ ท่าไม้ตาย: ส่งไปทั้ง camelCase และ snake_case ดักไว้ทุกทาง!
    const updatePayload = commentMode === 'reject' ? { status: 'Rejected', comment: commentText }
      : commentMode === 'close' ? {
        status: 'Closed', 
        rootCause: rootCause,         // แบบที่ 1
        root_cause: rootCause,        // แบบที่ 2
        Solution: solution,           // แบบที่ 1
        solution: solution,           // แบบที่ 2
        comment: commentText || undefined,
        stockItems: selectedStockItems.length > 0 ? selectedStockItems : undefined,
        stock_items: selectedStockItems.length > 0 ? selectedStockItems : undefined,
        // ✅ Safety checklist (ส่งทั้ง camelCase และ snake_case เหมือนฟิลด์อื่น)
        safetyPlugOk: safetyChecks.plug,
        safety_plug_ok: safetyChecks.plug,
        safetyCableOk: safetyChecks.cable,
        safety_cable_ok: safetyChecks.cable,
        safetyAreaOk: safetyChecks.area,
        safety_area_ok: safetyChecks.area,
        // ค่าเป็น 'ok' | 'not_ok' | 'na' (ดูด้านบน)
        closing_images: closingImageUrls
      }
      : commentMode === 'hold' ? { 
        status: 'On Hold', 
        holdReason: holdReason,       // แบบที่ 1
        hold_reason: holdReason,      // แบบที่ 2
        expectedAt: expectedAt || null, 
        expected_at: expectedAt || null 
      }
      : { comment: commentText };

    try {
      await ticketAPI.updateTicket(selectedTicket.id, updatePayload);
      showNotification(commentMode === 'close' ? 'ปิดเคสสำเร็จ' : commentMode === 'reject' ? 'ปฏิเสธเคสแล้ว' : 'เพิ่มความคิดเห็นแล้ว', 'success');
      if (commentMode === 'close') setConfettiKey(k => k + 1);
      setCommentModalOpen(false); setCommentText(''); setRootCause(''); setSolution(''); setHoldReason(''); setExpectedAt('');
      setSafetyChecks({ plug: null, cable: null, area: null });
      setClosingFiles([]); setClosingMessage('');
      setSelectedStockItems([]); closeStockPicker();
      setCloseHelpers([]);

      setCommentMode('comment'); setSelectedTicket(null); fetchRequests();
    } catch (err) {
      // 💡 จุดสังเกต: ถ้าพังอีก มันจะแจ้งข้อความ Error จาก Backend ออกมาที่หน้าจอ (Toast) 
      const msg = err.response?.data?.message || 'Failed to save';
      // Lines the Stock system already withdrew are dropped from the list, so a retry only sends what is left
      const withdrawn = err.response?.data?.withdrawn;
      if (Array.isArray(withdrawn) && withdrawn.length > 0) {
        setSelectedStockItems(prev => prev.filter(i => !withdrawn.includes(i.lineId)));
      }
      showNotification(msg, 'error');
      console.error("Save Comment Error:", err.response || err);
    }
  };
  const openCommentModal = (mode = 'comment') => {
    setCommentMode(mode); setCommentText(''); setCommentModalOpen(true);
    if (mode === 'close') {
      setSelectedStockItems([]); closeStockPicker();
      setSafetyChecks({ plug: null, cable: null, area: null });
      setCloseHelpers([]);
      setHelperOpen(false);
    }
  };

  const handleAcceptTicket = async () => {
    try {
      // 🧹 เพิ่มการล้างข้อความ [Action] เก่าทิ้ง แบบเดียวกับ Assign
      let cleanNotes = selectedTicket.notes || '';
      cleanNotes = cleanNotes.replace(/\n\n\[Action\][\s\S]*$/, '');

      await ticketAPI.updateTicket(selectedTicket.id, {
        status: 'In Progress',
        empCodeAssigned: user?.empcode,
        empCode_assigned: user?.empcode,
        // ✅ ใช้ cleanNotes ทับลงไป
        notes: cleanNotes + `\n\n[Action] รับเคสโดย ${user?.name || 'IT Staff'}`
      });
      showNotification('รับเคสเรียบร้อย', 'success');
      setSelectedTicket(null);
      fetchRequests();
    } catch (err) {
      showNotification('ไม่สามารถรับเคสได้', 'error');
    }
  };

  const handleAssignTicket = async (empCode, { setInProgress = false, staffName = empCode } = {}) => {
    try {
      // 🧹 ล้างข้อความ [Action] เก่าทิ้ง
      let cleanNotes = selectedTicket.notes || '';
      cleanNotes = cleanNotes.replace(/\n\n\[Action\][\s\S]*$/, '');

      const payload = {
        EmpCodeAssigned: empCode,
        empCodeAssigned: empCode,
        empCode_assigned: empCode,
        emp_code_assigned: empCode,
        notes: cleanNotes + `\n\n[Action] โอนเคสให้ ${staffName}` // ✅ ใช้ staffName ที่ส่งมา
      };

      if (setInProgress) {
        payload.status = 'In Progress';
        payload.notes = cleanNotes + `\n\n[Action] มอบหมายเคสให้ ${staffName}`;
      }

      await ticketAPI.updateTicket(selectedTicket.id, payload);
      showNotification('มอบหมายเคสเรียบร้อย', 'success');
      setSelectedTicket(null);
      fetchRequests();
    } catch (err) {
      console.error("Assign Error:", err); // ใส่ไว้เผื่อดูใน Console
      const msg = err.response?.data?.message || 'ไม่สามารถมอบหมายเคสได้';
      showNotification(msg, 'error');
    }
  };



  const handleDeleteTicket = async () => {
    try {
      await ticketAPI.deleteTicket(selectedTicket.id);
      showNotification('ลบเคสเรียบร้อย', 'success');
      setSelectedTicket(null); fetchRequests();
    } catch (err) {
      if (err.response?.status === 404) {
        showNotification('เคสนี้ถูกลบไปแล้ว', 'info');
        setSelectedTicket(null); fetchRequests();
      } else {
        showNotification('ลบเคสไม่สำเร็จ', 'error');
      }
    }
  };

  const handleCancelTicket = async () => {
    try {
      await ticketAPI.updateTicket(selectedTicket.id, { status: 'Cancelled', comment: 'ยกเลิกโดยผู้แจ้ง' });
      showNotification('ยกเลิก Ticket เรียบร้อย', 'success');
      setSelectedTicket(null); fetchRequests();
    } catch (err) { showNotification('ไม่สามารถยกเลิก Ticket ได้', 'error'); }
  };

  // Requester edits their own Open ticket; the backend validates and writes the history entry
  const handleRequesterEdit = async (payload) => {
    try {
      await ticketAPI.requesterEditTicket(selectedTicket.id, payload);
      showNotification('บันทึกการแก้ไขเรียบร้อย', 'success');
      await fetchTicketDetails(selectedTicket.id);
      fetchRequests();
      return true;
    } catch (err) {
      showNotification(err?.response?.data?.message || 'ไม่สามารถบันทึกการแก้ไขได้', 'error');
      return false;
    }
  };

  const handleResumeTicket = async () => {
    try {
      await ticketAPI.updateTicket(selectedTicket.id, {
        status: 'In Progress',
        comment: 'กลับมาดำเนินการต่อแล้ว'
      });
      showNotification('เลิกพักเคสเรียบร้อย', 'success');
      setSelectedTicket(null);
      fetchRequests();
    } catch (err) {
      showNotification('ไม่สามารถเลิกพักเคสได้', 'error');
    }
  };

  const handleAddHelper = async (empCode) => {
    try {
      await ticketAPI.addHelper(selectedTicket.id, empCode);
      showNotification('เพิ่ม Helper เรียบร้อย', 'success');
      fetchTicketDetails(selectedTicket.id);
    } catch (err) {
      showNotification('ไม่สามารถเพิ่ม Helper ได้', 'error');
    }
  };

  const handleRemoveHelper = async (empCode) => {
    try {
      await ticketAPI.removeHelper(selectedTicket.id, empCode);
      showNotification('ลบ Helper เรียบร้อย', 'success', { label: 'เลิกทำ', onClick: () => handleAddHelper(empCode) });
      fetchTicketDetails(selectedTicket.id);
    } catch (err) {
      showNotification('ไม่สามารถลบ Helper ได้', 'error');
    }
  };

  const filteredRequests = useMemo(() => {
    let result = requests;

    if (currentView === 'mine') result = result.filter(r => r.empCode_created === user?.empcode);
    if (currentView === 'incharge') result = result.filter(r => r.empCode_assigned === user?.empcode);

    if (debouncedSearchQuery) {
      const q = debouncedSearchQuery.toLowerCase();
      result = result.filter(r =>
        r.project_name?.toLowerCase().includes(q) ||
        r.req_id?.toLowerCase().includes(q) ||
        r.location?.toLowerCase().includes(q) ||
        r.requester_name?.toLowerCase().includes(q) ||
        r.problem_subtype_name?.toLowerCase().includes(q)
      );
    }

    if (filterStatus) result = result.filter(r => r.status === filterStatus);
    if (filterPriority) result = result.filter(r => r.priority === filterPriority);
    if (filterType) result = result.filter(r => (r.problem_type_name || r.request_type) === filterType);
    if (filterSubtype) result = result.filter(r => r.problem_subtype_name === filterSubtype);
    if (filterAssignee) result = result.filter(r =>
      filterAssignee === 'unassigned'
        ? !r.empCode_assigned
        : r.empCode_assigned === filterAssignee
    );
    if (filterDate) {
      const now = new Date();
      result = result.filter(r => {
        const d = new Date(r.created_at);
        if (filterDate === 'today') return d.toDateString() === now.toDateString();
        if (filterDate === 'week') return (now - d) <= 7 * 86400000;
        if (filterDate === 'month') return (now - d) <= 30 * 86400000;
        return true;
      });
    }

    result = [...result].sort((a, b) => {
      let valA = a[sortField], valB = b[sortField];
      if (sortField === 'priority') {
        const order = { Critical: 0, High: 1, Medium: 2, Normal: 3 };
        valA = order[valA] ?? 9; valB = order[valB] ?? 9;
      } else if (typeof valA === 'string') {
        valA = valA?.toLowerCase(); valB = valB?.toLowerCase();
      } else {
        valA = new Date(valA); valB = new Date(valB);
      }
      if (valA < valB) return sortDir === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [requests, currentView, debouncedSearchQuery, filterStatus, filterPriority, filterType, filterSubtype, filterAssignee, filterDate, sortField, sortDir, user?.empcode]);

  const totalPages = Math.ceil(filteredRequests.length / ITEMS_PER_PAGE);
  const paginatedRequests = filteredRequests.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  useEffect(() => { setCurrentPage(1); }, [filterStatus, filterPriority, filterType, filterSubtype, filterAssignee, filterDate, searchQuery, currentView]);


  const uniqueTypes = [...new Set(requests.map(r => r.problem_type_name || r.request_type).filter(Boolean))];
  const uniqueAssignees = [...new Map(requests.filter(r => r.empCode_assigned).map(r => [r.empCode_assigned, r.assigned_name || r.empCode_assigned])).entries()];
  const activeFilterCount = [filterStatus, filterPriority, filterType, filterSubtype, filterAssignee, filterDate].filter(Boolean).length;
  const uniqueSubtypes = useMemo(() => {
    const source = filterType
      ? requests.filter(r => (r.problem_type_name || r.request_type) === filterType)
      : requests;
    return [...new Set(source.map(r => r.problem_subtype_name).filter(Boolean))];
  }, [requests, filterType]);

  const matchesCurrentView = (r) => {
    if (currentView === 'mine') return r.empCode_created === user?.empcode;
    if (currentView === 'incharge') return r.empCode_assigned === user?.empcode;
    return true;
  };

  const getPriorityStyle = (priority) => {
    switch (priority) {
      case 'Normal': return 'text-ink-soft bg-paper border-line';
      case 'Medium': return 'text-amber-700 bg-amber-50 border-amber-300';
      case 'High': return 'text-orange-700 bg-orange-50 border-orange-300';
      case 'Critical': return 'text-white bg-red-600 border-red-700';
      default: return 'text-ink-soft bg-paper border-line';
    }
  };

  const getPriorityStripe = (priority) => {
    switch (priority) {
      case 'Critical': return 'bg-rose-600';
      case 'High': return 'bg-orange-500';
      case 'Medium': return 'bg-amber-500';
      default: return 'bg-slate-400';
    }
  };

  const getPriorityBorder = (priority) => {
    switch (priority) {
      case 'Critical': return 'border-l-red-600';
      case 'High': return 'border-l-orange-500';
      case 'Medium': return 'border-l-amber-500';
      default: return 'border-l-slate-400';
    }
  };

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  const SortIcon = ({ field }) => {
    if (sortField !== field) return <span className="text-slate-300 ml-1">↕</span>;
    return <span className="text-blue-500 ml-1">{sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  const greetingTime = () => {
    const h = new Date().getHours();
    if (h < 12) return 'GOOD MORNING';
    if (h < 17) return 'GOOD AFTERNOON';
    return 'GOOD EVENING';
  };

  return (
    <div className="min-h-screen bg-paper text-ink font-sans flex flex-col md:flex-row overflow-hidden">

      {showConfetti && <Confetti key={confettiKey} onDone={() => setShowConfetti(false)} />}

      <ToastNotification
        message={notification?.message}
        type={notification?.type}
        action={notification?.action}
        onDismiss={() => setNotification(null)}
      />

      {/* Mobile Navbar */}
      <MobileNavbar user={user} onMenuClick={() => setMobileOpen(true)} />

      {/* Sidebar */}
      <Sidebar user={user} isITStaff={isITStaff} logout={logout} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

      {/* Main Content Area - Formal Sharp Borders */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden p-0 md:p-6">
        <div className="bg-surface rounded-lg shadow-soft flex flex-col h-full overflow-hidden border border-line">

          {/* Header */}
          <header className="dash-rise px-6 py-5 border-b border-line bg-surface flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 shrink-0">
            <div>
              <p className="text-xs font-semibold text-muted mb-1">{greetingTime()}</p>
              <h1 className="font-display text-2xl font-bold text-ink tracking-tight flex items-center gap-2">
                {currentView === 'all' ? 'All IT Tickets' : currentView === 'incharge' ? 'Tickets In Charge' : 'My IT Tickets'}
              </h1>
              <div className="flex items-center gap-2 mt-1.5 text-xs font-medium text-muted">
                <span className={`w-2 h-2 rounded-full ${liveStatus === 'online' ? 'bg-teal animate-pulse' : liveStatus === 'connecting' ? 'bg-amber animate-pulse' : 'bg-rose'}`} />
                <span>{liveStatus === 'online' ? 'Live' : liveStatus === 'connecting' ? 'Connecting' : 'Offline'}</span>
                {lastSyncedAt && <span className="text-muted ml-1">• Synced {formatDateShort(lastSyncedAt)}</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto">

              {/* User manual: PDF in the public folder, opens in a new tab */}
              <a
                href={`${import.meta.env.BASE_URL}manual/user-manual.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-soft shadow-soft transition-colors hover:bg-paper hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-600/40 focus-visible:border-blue-600 focus-visible:text-ink"
              >
                <BookOpen className="w-4 h-4" /> คู่มือการใช้งาน
              </a>

              {/* Tab Toggles - pill group (บนมือถือเท่านั้น: บนเดสก์ท็อปใช้เมนู sidebar แทน) */}
              <div className="flex md:hidden rounded-full border border-line bg-paper p-1 gap-1">
                {isStaffRole && <button onClick={() => navigate('/?view=all')} className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${currentView === 'all' ? 'bg-ink text-white shadow-soft' : 'text-ink-soft hover:bg-surface'}`}>All Tickets</button>}
                <button onClick={() => navigate('/?view=mine')} className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${currentView === 'mine' ? 'bg-ink text-white shadow-soft' : 'text-ink-soft hover:bg-surface'}`}>My Tickets</button>
                {isITStaff && (
                  <button onClick={() => navigate('/?view=incharge')} className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${currentView === 'incharge' ? 'bg-ink text-white shadow-soft' : 'text-ink-soft hover:bg-surface'}`}>In Charge</button>
                )}
              </div>

              {/* Grid / List Layout Switcher */}
              <div className="flex rounded-full border border-line bg-paper p-1 gap-1">
                <button
                  onClick={() => setLayoutMode('list')}
                  className={`p-1.5 rounded-full transition-all ${layoutMode === 'list' ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink'}`}
                  title="List View"
                  aria-label="List view"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setLayoutMode('grid')}
                  className={`p-1.5 rounded-full transition-all ${layoutMode === 'grid' ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink'}`}
                  title="Grid View"
                  aria-label="Grid view"
                >
                  <Grid className="w-4 h-4" />
                </button>
              </div>

              {/* Search Bar */}
              <div className="relative w-full min-w-[200px] sm:w-64">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text" placeholder="ค้นหาเลขที่, โครงการ, สถานที่..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-paper border border-line rounded-full text-sm text-ink-soft placeholder:text-muted focus:outline-none focus:border-ink focus:bg-surface focus:ring-4 focus:ring-ink/10 transition-all"
                />
              </div>

              {/* Notification sound toggle */}
              <button
                type="button"
                onClick={() => { const next = !soundOn; setSoundOn(next); setSoundOnState(next); }}
                aria-pressed={soundOn}
                aria-label={soundOn ? 'ปิดเสียงแจ้งเตือน' : 'เปิดเสียงแจ้งเตือน'}
                title={soundOn ? 'เสียงแจ้งเตือนเปิดอยู่' : 'เสียงแจ้งเตือนปิดอยู่'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:text-ink"
              >
                {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              {/* Primary Action Button */}
              <button onClick={() => setIsModalOpen(true)} className="lift flex items-center justify-center gap-2 bg-ink hover:bg-ink-soft text-white px-5 py-2 rounded-full text-sm font-semibold shadow-soft transition-colors shrink-0 active:scale-95">
                <Plus className="w-4 h-4" /> New Ticket
              </button>
            </div>

          </header>

          {/* Scrollable Dashboard Body */}
          <div className="dash-rise flex-1 overflow-y-auto p-4 sm:p-6 bg-paper text-ink custom-scrollbar">

            {/* KPI Cards - Minimalist formal style */}
            <div className="grid grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
              {[
                {
                  label: 'เคสทั้งหมด', desc: 'ทั้งหมดในระบบ',
                  value: requests.filter(matchesCurrentView).length,
                  Icon: Ticket, chip: 'bg-slate-100 text-slate-600',
                  filterVal: ''
                },
                {
                  label: 'รอรับเรื่อง', desc: 'รอรับเรื่อง',
                  value: requests.filter(r => matchesCurrentView(r) && r.status === 'Open').length,
                  Icon: Inbox, chip: 'bg-blue-50 text-blue-600',
                  filterVal: 'Open'
                },
                {
                  label: 'กำลังดำเนินการ', desc: 'กำลังดำเนินการ',
                  value: requests.filter(r => matchesCurrentView(r) && r.status === 'In Progress').length,
                  Icon: Wrench, chip: 'bg-amber-50 text-amber-600',
                  filterVal: 'In Progress'
                },
                {
                  label: 'พักไว้', desc: 'พักไว้ (รออะไหล่)',
                  value: requests.filter(r => matchesCurrentView(r) && r.status === 'On Hold').length,
                  Icon: Clock, chip: 'bg-orange-50 text-orange-600',
                  filterVal: 'On Hold'
                },
                {
                  label: 'ปิดแล้ว', desc: 'ปิดงานแล้ว',
                  value: requests.filter(r => matchesCurrentView(r) && r.status === 'Closed').length,
                  Icon: CheckCircle, chip: 'bg-teal-50 text-teal-700',
                  filterVal: 'Closed'
                },
              ].map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setFilterStatus(prev => prev === s.filterVal ? '' : s.filterVal)}
                  aria-pressed={filterStatus === s.filterVal}
                  {...spotlightProps}
                  className={`spotlight group chip-wiggle lift flex min-h-[120px] flex-col justify-between rounded-lg border bg-surface p-5 text-left
                    ${filterStatus === s.filterVal ? 'border-ink ring-2 ring-ink/10 shadow-lift' : 'border-line shadow-soft'}`}
                >
                  <span className={`chip-icon flex h-9 w-9 items-center justify-center rounded-lg ${s.chip}`}>
                    <s.Icon className="h-4 w-4" />
                  </span>
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <p className="font-display text-4xl font-bold leading-none text-ink tabular-nums">{isLoading ? "—" : <CountUp value={s.value} />}</p>
                    {!isLoading && <Sparkline values={dailyCounts(requests, r => matchesCurrentView(r) && (!s.filterVal || r.status === s.filterVal))} stroke="#3b82f6" />}
                  </div>
                  <div className="mt-2 min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-soft">{s.label}</p>
                    <p className="truncate text-xs text-muted">{s.desc}</p>
                  </div>
                </button>
              ))}
            </div>

            {/* Filter Bar */}
            <div className="flex items-center gap-3 mb-5 flex-wrap">
              <button
                onClick={() => setShowFilter(v => !v)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold border transition-all ${showFilter || activeFilterCount > 0
                  ? 'bg-ink text-white border-ink shadow-soft'
                  : 'bg-surface text-ink-soft border-line hover:bg-paper'
                  }`}
              >
                <Filter className="w-3.5 h-3.5" />
                ตัวกรอง
                {activeFilterCount > 0 && (
                  <span className="bg-surface text-ink rounded-full px-1.5 py-0.5 text-xs font-bold">{activeFilterCount}</span>
                )}
              </button>

              {/* {Active filter chips */}
              {filterStatus && <Chip label={filterStatus} onRemove={() => setFilterStatus('')} />}
              {filterPriority && <Chip label={filterPriority} onRemove={() => setFilterPriority('')} />}
              {filterType && <Chip label={filterType} onRemove={() => setFilterType('')} />}
              {filterSubtype && <Chip label={filterSubtype} onRemove={() => setFilterSubtype('')} />}
              {filterDate && <Chip label={{ today: 'Today', week: 'This Week', month: 'This Month' }[filterDate]} onRemove={() => setFilterDate('')} />}
              {filterAssignee && <Chip label={filterAssignee === 'unassigned' ? 'Unassigned' : uniqueAssignees.find(([k]) => k === filterAssignee)?.[1] || filterAssignee} onRemove={() => setFilterAssignee('')} />}

              {activeFilterCount > 0 && (
                <button
                  onClick={() => { setFilterStatus(''); setFilterPriority(''); setFilterType(''); setFilterSubtype(''); setFilterAssignee(''); setFilterDate(''); }}
                  className="text-xs font-semibold text-rose-500 hover:text-rose-700 transition-colors"
                >
                  Clear all
                </button>
              )}

              <span className="ml-auto text-xs font-semibold text-muted">พบ {filteredRequests.length} รายการ</span>
              <button
                type="button"
                onClick={() => exportTicketsCsv(filteredRequests)}
                disabled={filteredRequests.length === 0}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:border-ink-soft disabled:opacity-40"
              >
                ส่งออก CSV
              </button>
            </div>

            {/* Filter Panel */}
            {showFilter && (
              <div className="bg-surface rounded-lg border border-line shadow-soft p-4 mb-5 grid grid-cols-2 md:grid-cols-6 gap-4">
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5">สถานะ</label>
                  <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500">
                    <option value="">All Statuses</option>
                    {['Open', 'In Progress', 'On Hold', 'Closed', 'Rejected', 'Cancelled'].map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5">ความเร่งด่วน</label>
                  <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500">
                    <option value="">All Priorities</option>
                    {['Critical', 'High', 'Medium', 'Normal'].map(s => <option key={s} value={s}>{getPriorityLabel(s)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5">Request Type</label>
                  <select value={filterType} onChange={e => setFilterType(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500">
                    <option value="">All Types</option>
                    {uniqueTypes.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5">Sub-type</label>
                  <select value={filterSubtype} onChange={e => setFilterSubtype(e.target.value)}
                    disabled={uniqueSubtypes.length === 0}
                    className="w-full bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500 disabled:opacity-40 disabled:cursor-not-allowed">
                    <option value="">All Sub-types</option>
                    {uniqueSubtypes.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5">Assignee</label>
                  <select value={filterAssignee} onChange={e => setFilterAssignee(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500">
                    <option value="">All Assignees</option>
                    <option value="unassigned">Unassigned</option>
                    {uniqueAssignees.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5">วันที่สร้าง</label>
                  <select value={filterDate} onChange={e => setFilterDate(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500">
                    <option value="">Any Time</option>
                    <option value="today">Today</option>
                    <option value="week">This Week</option>
                    <option value="month">This Month</option>
                  </select>
                </div>
                {/* มุมมองที่บันทึกไว้ อยู่ในตัวกรองเพื่อไม่ให้แถวเครื่องมือหลักแน่น */}
                <div className="col-span-2 md:col-span-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <span className="text-xs font-bold text-muted">มุมมองที่บันทึกไว้</span>
                  <SavedViews
                    hasActive={activeFilterCount > 0 || !!searchQuery}
                    current={{ searchQuery, filterStatus, filterPriority, filterType, filterSubtype, filterAssignee, filterDate }}
                    onApply={(f) => {
                      setSearchQuery(f.searchQuery || ''); setFilterStatus(f.filterStatus || ''); setFilterPriority(f.filterPriority || '');
                      setFilterType(f.filterType || ''); setFilterSubtype(f.filterSubtype || ''); setFilterAssignee(f.filterAssignee || ''); setFilterDate(f.filterDate || '');
                    }}
                  />
                </div>
              </div>
            )}

            {showFilter && (
              <div className="bg-surface rounded-lg border border-line shadow-soft p-4 mb-5">
                <label className="block text-xs font-bold text-muted mb-1.5">
                  ดูข้อมูลย้อนหลัง (เฉพาะเคสที่ปิด/ยกเลิกแล้ว — เคสที่ยังไม่ปิดแสดงเสมออยู่แล้ว)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="date" value={historyStartDate} onChange={e => setHistoryStartDate(e.target.value)}
                    className="bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500" />
                  <span className="text-xs text-muted">ถึง</span>
                  <input type="date" value={historyEndDate} onChange={e => setHistoryEndDate(e.target.value)}
                    className="bg-paper border border-line rounded-lg p-2 text-xs font-medium text-ink-soft focus:outline-none focus:border-blue-500" />
                  {(historyStartDate || historyEndDate) && (
                    <button onClick={() => { setHistoryStartDate(''); setHistoryEndDate(''); }}
                      className="text-xs font-semibold text-rose-500 hover:text-rose-700 transition-colors">
                      รีเซ็ต (กลับไปดู 180 วันล่าสุด)
                    </button>
                  )}
                  <span className="text-xs text-muted ml-auto">
                    {historyStartDate || historyEndDate ? '' : 'ค่าเริ่มต้น: 180 วันล่าสุด'}
                  </span>
                </div>
              </div>
            )}

            {/* Loading & Empty States Management */}
            {isLoading ? (
              <SkeletonRows rows={5} />
            ) : filteredRequests.length === 0 ? (
              <div className="dash-rise bg-surface border border-line rounded-lg shadow-soft">
                <EmptyState
                  icon={Sparkles}
                  title="ยังไม่พบรายการ"
                  description="ลองเปลี่ยนคำค้นหาหรือตัวกรองดูนะ"
                />
              </div>
            ) : layoutMode === 'grid' ? (

              /* --- GRID VIEW LAYOUT (Formal) --- */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-in fade-in">
                {paginatedRequests.map((req) => {
                  const requestType = req.problem_type_name || req.request_type || 'General Request';
                  return (
                    <div
                      key={req.id}
                      onClick={() => fetchTicketDetails(req.id)}
                      className="lift relative overflow-hidden bg-surface rounded-lg border border-line p-4 shadow-soft hover:border-ink-soft cursor-pointer flex flex-col group"
                    >
                      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${getPriorityStripe(req.priority)}`} />
                      <div className="flex justify-between items-start mb-3">
                        <span className={`inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-lg text-xs font-bold border ${getPriorityStyle(req.priority)}`}>
                          {renderPriorityIcon(req.priority)}
                          {getPriorityLabel(req.priority)}
                        </span>
                        {/* ✅ ใช้ Emoji นำหน้าสถานะ */}
                        <StatusBadge status={req.status} />
                      </div>

                      <h3 className="font-semibold text-ink text-sm mb-1 group-hover:text-blue-600 line-clamp-2 transition-colors">
                        {req.project_name}
                      </h3>

                      <div className="flex items-center gap-2 mb-3">
                        <p className="text-xs text-muted font-mono">{req.req_id}</p>
                        {req.status === 'Open' && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-lg text-[9px] font-bold bg-red-600 text-white">
                            New
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-muted mb-4 flex flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="[&_svg]:w-3.5 [&_svg]:h-3.5 text-muted flex items-center justify-center shrink-0">
                            {getRequestTypeIcon(requestType)}
                          </span>
                          <span className="truncate">{requestType}</span>
                        </span>
                        {req.problem_subtype_name && (
                          <span className="text-xs text-muted pl-5 truncate">
                            › {req.problem_subtype_name}
                          </span>
                        )}
                      </div>

                      <div className="mt-auto border-t border-line pt-3 flex flex-col gap-2">
                        <div className="flex justify-between items-center text-xs text-muted">
                          <span className="flex items-center gap-1 truncate max-w-[60%]">
                            <MapPin className="w-3.5 h-3.5 text-muted shrink-0" />
                            <span className="truncate">{req.location}</span>
                          </span>
                          <span className="shrink-0">{formatDateShort(req.target_date)}</span>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1">
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-muted" />
                            <span className="text-slate-700">{req.requester_name?.split(' ')[0] || req.empCode_created}</span>
                          </div>

                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted">Assigned:</span>
                            {req.empCode_assigned ? (
                              <span className="text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200 text-xs font-semibold">
                                {req.assigned_name?.split(' ')[0] || req.empCode_assigned}
                              </span>
                            ) : (
                              <span className="text-muted bg-paper px-2 py-0.5 rounded-lg border border-line border-dashed text-xs font-medium">
                                Unassigned
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (

              /* --- LIST VIEW LAYOUT (Formal Table) --- */
              <div className="bg-surface border border-line rounded-lg shadow-soft overflow-x-auto animate-in fade-in">
                <table className="w-full text-left text-sm border-collapse min-w-[1000px]">
                  <thead className="bg-paper border-b border-line text-ink-soft text-xs font-semibold tracking-wider">
                    <tr>
                      <th className="w-1 p-0"></th>
                      <th className="pl-4 pr-2 py-3 cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('priority')}>ความเร่งด่วน<SortIcon field="priority" /></th>
                      <th className="px-3 py-3 cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('req_id')}>เลขเคส<SortIcon field="req_id" /></th>
                      <th className="px-3 py-3 cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('project_name')}>ปัญหา / เคส<SortIcon field="project_name" /></th>
                      <th className="px-3 py-3 cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('status')}>สถานะ<SortIcon field="status" /></th>
                      <th className="w-[180px] min-w-[180px] px-3 py-3">สถานที่</th>
                      <th className="px-3 py-3">ผู้แจ้ง</th>
                      <th className="px-3 py-3">ผู้รับผิดชอบ</th>
                      <th className="px-4 py-3 text-right cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('created_at')}>วันที่สร้าง<SortIcon field="created_at" /></th>
                      <th className="pr-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedRequests.map((req) => {
                      const isNewTicket = req.status === 'Open' || (!req.empCode_assigned && !['Rejected', 'Closed', 'Cancelled'].includes(req.status));
                      const [mainLocation, subLocation] = (req.location || '').split(' › ', 2);

                      return (
                        <tr
                          key={req.id}
                          onClick={() => fetchTicketDetails(req.id)}
                          className="group cursor-pointer hover:bg-paper transition-colors"
                        >
                          <td className={`w-1 p-0 border-l-[3px] ${getPriorityBorder(req.priority)}`}></td>

                          {/* Priority */}
                          <td className="pl-4 pr-2 py-3">
                            <span className={`inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 rounded-lg text-xs font-bold border ${getPriorityStyle(req.priority)}`}>
                              {renderPriorityIcon(req.priority)}
                              {getPriorityLabel(req.priority)}
                            </span>
                          </td>

                          {/* Ticket No. */}
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5">
                              <p className="text-[12px] font-mono text-ink-soft whitespace-nowrap">{req.req_id}</p>
                              {isNewTicket && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-lg text-[9px] font-bold bg-red-600 text-white">
                                  New
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Problem | Ticket */}
                          <td className="px-3 py-3">
                            <p title={req.project_name} className="font-medium text-ink group-hover:text-blue-600 transition-colors line-clamp-1">
                              {req.project_name}
                            </p>
                            <p className="text-xs text-muted mt-1 flex items-center gap-1 truncate">
                              <span className="[&_svg]:w-3 [&_svg]:h-3 text-muted shrink-0">
                                {getRequestTypeIcon(req.problem_type_name || req.request_type)}
                              </span>
                              <span className="truncate">{req.problem_type_name || req.request_type}</span>
                              {req.problem_subtype_name && (
                                <span className="text-muted shrink-0">› {req.problem_subtype_name}</span>
                              )}
                            </p>
                          </td>

                          {/* Status */}
                          <td className="px-3 py-3">
                            {/* ✅ ใช้ Emoji นำหน้าสถานะ */}
                            <StatusBadge status={req.status} />
                          </td>

                          {/* Location */}
                          <td className="w-[180px] min-w-[180px] px-3 py-3 text-xs text-ink-soft">
                            <span className="flex items-start gap-1">
                              <MapPin className="w-3.5 h-3.5 text-muted shrink-0" />
                              <span className="flex min-w-0 max-w-[160px] flex-col leading-4">
                                <span className="truncate" title={mainLocation}>{mainLocation}</span>
                                {subLocation && <span className="truncate text-muted" title={subLocation}>{subLocation}</span>}
                              </span>
                            </span>
                          </td>

                          {/* Requester */}
                          <td className="px-3 py-3 text-xs text-ink-soft">
                            <span className="text-slate-700">{req.requester_name?.split(' ')[0] || req.empCode_created}</span>
                          </td>

                          {/* In Charge */}
                          <td className="px-3 py-3 text-xs">
                            {req.empCode_assigned ? (
                              <span className="inline-flex font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded-lg truncate max-w-[120px]">
                                {req.assigned_name?.split(' ')[0] || req.empCode_assigned}
                              </span>
                            ) : (
                              <span className="inline-flex text-muted bg-paper px-2 py-1 rounded-lg border border-dashed border-line">
                                Unassigned
                              </span>
                            )}
                          </td>

                          {/* Date Created */}
                          <td className="px-4 py-3 text-right">
                            <p className="text-xs text-ink-soft">{formatDateShort(req.created_at)}</p>
                          </td>

                          {/* Chevron */}
                          <td className="pr-4 py-3 text-right">
                            <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-500 transition-colors inline-block" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {filteredRequests.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 mt-4 bg-surface border border-line rounded-lg shadow-soft">
                <p className="text-xs font-medium text-muted">
                  แสดง {(currentPage - 1) * ITEMS_PER_PAGE + 1} ถึง {Math.min(currentPage * ITEMS_PER_PAGE, filteredRequests.length)} จาก {filteredRequests.length} รายการ
                </p>
                <div className="flex items-center gap-1">
                  <button onClick={() => setCurrentPage(1)} disabled={currentPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-soft hover:bg-paper disabled:opacity-30 transition-colors">หน้าแรก</button>
                  <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-soft hover:bg-paper disabled:opacity-30 transition-colors">ก่อนหน้า</button>

                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let page;
                    if (totalPages <= 5) page = i + 1;
                    else if (currentPage <= 3) page = i + 1;
                    else if (currentPage >= totalPages - 2) page = totalPages - 4 + i;
                    else page = currentPage - 2 + i;
                    return (
                      <button key={page} onClick={() => setCurrentPage(page)}
                        className={`w-8 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${currentPage === page
                          ? 'bg-ink text-white border-ink'
                          : 'bg-surface text-ink-soft border-line hover:bg-paper'
                          }`}>{page}</button>
                    );
                  })}

                  <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                    className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-soft hover:bg-paper disabled:opacity-30 transition-colors">ถัดไป</button>
                  <button onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages}
                    className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-soft hover:bg-paper disabled:opacity-30 transition-colors">หน้าสุดท้าย</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* --- PREMIUM CENTERED MODAL (TICKET DETAILS) --- */}
      <TicketDetailModal
        ticket={selectedTicket}
        onClose={() => setSelectedTicket(null)}
        ticketHistory={ticketHistory}
        user={user}
        isITStaff={isITStaff}
        formatters={{
          formatDateShort,
          formatElapsedTime,
          formatThaiDateTime,
          getStatusStyle,
          getPriorityStyle,
          getRequestTypeIcon,
          getDeviceTypeColor,
          displayStatusLabel
        }}
        actions={{
          openCommentModal,
          openConfirm,
          handleAcceptTicket,
          handleCancelTicket,
          handleRequesterEdit,
          handleDeleteTicket,
          handleResumeTicket,
          handleAddHelper,
          handleRemoveHelper,
          handleAssignTicket,
          fetchTicketDetails,
          setCommentMode,
          setCommentText,
          setCommentModalOpen,
          isDeleting
        }}
      />

      {/* --- MODALS --- */}

      {/* Comment/Close Modal */}
      {commentModalOpen && selectedTicket && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick={() => setCommentModalOpen(false)}></div>
          <div onPaste={commentMode === 'close' ? handleClosingPaste : undefined} className={`bg-surface rounded-lg w-full ${commentMode === 'close' ? 'max-w-4xl' : 'max-w-lg max-h-[90vh]'} shadow-2xl z-[90] p-6 sm:p-8 border border-line animate-in zoom-in-95 overflow-visible flex flex-col`}>
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                {commentMode === 'close' && (
                  <div className="w-10 h-10 rounded-lg bg-paper text-ink-soft flex items-center justify-center border border-line">
                    <CheckCircle className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-bold text-ink">
                    {commentMode === 'reject' ? 'Reject Ticket'
                      : commentMode === 'close' ? 'Close Ticket'
                        : commentMode === 'hold' ? 'Hold Ticket'
                          : 'Add Comment'}
                  </h3>
                  {commentMode === 'close' && <p className="text-xs font-medium text-muted mt-0.5">บันทึกผลการแก้ไขและอุปกรณ์ที่ใช้กับเคสนี้</p>}
                </div>
              </div>
              <button onClick={() => setCommentModalOpen(false)} className="p-2 bg-paper hover:bg-paper rounded-lg transition-colors text-muted border border-line">
                <X className="w-4 h-4" />
              </button>
            </div>

            {commentMode === 'close' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 overflow-visible pr-1">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-ink-soft mb-1.5">สาเหตุของปัญหา <span className="text-rose-500">*</span></label>
                    <textarea rows="4" value={rootCause} onChange={(e) => setRootCause(e.target.value)}
                      className="w-full bg-paper border border-line rounded-lg p-3 text-sm text-ink-soft focus:bg-surface focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink resize-none transition-colors"
                      placeholder="เช่น RAM เสีย, อะไหล่ชำรุด..." />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink-soft mb-1.5">วิธีแก้ไข <span className="text-rose-500">*</span></label>
                    <textarea rows="4" value={solution} onChange={(e) => setSolution(e.target.value)}
                      className="w-full bg-paper border border-line rounded-lg p-3 text-sm text-ink-soft focus:bg-surface focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink resize-none transition-colors"
                      placeholder="เช่น เปลี่ยนอะไหล่, ตั้งค่าใหม่..." />
                  </div>
                {/* Optional closing photos (ไม่บังคับ สูงสุด 3 รูป) */}
                <div>
                  <p className="mb-1.5 text-xs font-bold text-ink-soft">
                    รูปหลังแก้ไข <span className="font-normal text-muted">(ไม่บังคับ สูงสุด {CLOSING_MAX_PHOTOS} รูป)</span>
                  </p>
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={(e) => { e.preventDefault(); setClosingDragActive(true); }}
                    onDragLeave={() => setClosingDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setClosingDragActive(false);
                      addClosingFiles(e.dataTransfer.files);
                    }}
                    className={`rounded-lg border-2 border-dashed p-4 text-center transition-colors ${closingDragActive ? 'border-ink bg-ink/5' : 'border-line bg-paper'}`}
                  >
                    <input
                      id="closing-photo-input" type="file" accept="image/*" multiple className="sr-only"
                      onChange={(e) => { addClosingFiles(e.target.files); e.target.value = ''; }}
                    />
                    <p className="text-xs font-semibold text-ink">ลากรูปมาวางที่นี่ หรือ</p>
                    <button
                      type="button"
                      disabled={closingFiles.length >= CLOSING_MAX_PHOTOS}
                      onClick={() => document.getElementById('closing-photo-input').click()}
                      className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Upload className="w-3.5 h-3.5" /> เลือกรูป
                    </button>
                    <p className="mt-2 text-xs text-muted">JPG, PNG, GIF ไม่เกิน 5MB ต่อรูป · วาง (Ctrl+V) ได้ด้วย</p>
                    {closingMessage && (
                      <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{closingMessage}</p>
                    )}
                    {closingFiles.length > 0 && (
                      <ul className="mt-3 grid grid-cols-3 gap-2">
                        {closingFiles.map((f, i) => (
                          <li key={`${f.name}-${f.size}-${i}`} className="relative">
                            <img src={closingPreviews[i]} alt={f.name} className="h-20 w-full rounded-lg border border-line object-cover" />
                            <button
                              type="button"
                              aria-label={`ลบรูป ${f.name}`}
                              onClick={() => setClosingFiles(prev => prev.filter((_, j) => j !== i))}
                              className="absolute right-1 top-1 rounded-full border border-line bg-surface/90 p-1 text-ink-soft hover:text-rose-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* ผู้ช่วยในเคส (ไม่บังคับ) - พับได้ */}
                <details className="group rounded-lg border border-line bg-paper p-4">
                  <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="text-xs font-bold text-ink-soft">ผู้ช่วยในเคส <span className="text-muted font-normal">(ไม่บังคับ)</span></p>
                      <p className="text-xs text-muted mt-0.5">ติ๊กเจ้าหน้าที่ที่ช่วยแก้ไข ระบบจะบันทึกก่อนปิดเคส</p>
                    </div>
                    {closeHelpers.length > 0 && (
                      <span className="shrink-0 rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700 border border-indigo-200">
                        เลือกแล้ว {closeHelpers.length} คน
                      </span>
                    )}
                  </div>
                  </summary>
                  <div className="mt-1">
                  <button
                    ref={helperBtnRef}
                    type="button"
                    aria-expanded={helperOpen}
                    onClick={() => setHelperOpen(o => !o)}
                    className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs font-semibold text-ink-soft transition-colors hover:border-ink-soft"
                  >
                    <span className="truncate">
                      {closeHelpers.length > 0
                        ? itStaffOptions.filter(s => closeHelpers.includes(s.empCode)).map(s => s.name).join(', ')
                        : 'เลือกผู้ช่วย'}
                    </span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${helperOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {helperOpen && helperPos && createPortal(
                    <div
                      ref={helperPanelRef}
                      style={{ position: 'fixed', top: helperPos.top, left: helperPos.left, width: helperPos.width, zIndex: 1000 }}
                      className="max-h-64 overflow-y-auto custom-scrollbar rounded-xl border border-white/60 bg-surface/90 shadow-lift backdrop-blur-xl divide-y divide-line animate-modal-pop"
                    >
                      {helperCandidates.length > 0 && (
                        <div className="sticky top-0 z-10 bg-surface p-2">
                          <input
                            autoFocus
                            value={helperQuery}
                            onChange={e => setHelperQuery(e.target.value)}
                            placeholder="ค้นหาชื่อหรือรหัส..."
                            aria-label="ค้นหาผู้ช่วย"
                            className="w-full rounded-lg border border-line bg-paper px-3 py-1.5 text-xs font-semibold text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                          />
                        </div>
                      )}
                      {helperShown.map(s => {
                        const on = closeHelpers.includes(s.empCode);
                        return (
                          <label key={s.empCode} className={`flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-paper ${on ? 'bg-indigo-50' : ''}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => setCloseHelpers(prev => on ? prev.filter(c => c !== s.empCode) : [...prev, s.empCode])}
                              className="h-4 w-4 shrink-0 accent-indigo-600"
                            />
                            <EmployeeAvatar empCode={s.empCode} name={s.name} size={32} />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{s.name}</span>
                            <span className="shrink-0 text-xs text-muted">{s.empCode}</span>
                          </label>
                        );
                      })}
                      {itStaffOptions.length === 0 && <p className="px-3 py-4 text-center text-xs text-muted">กำลังโหลดรายชื่อ...</p>}
                      {itStaffOptions.length > 0 && helperCandidates.length === 0 && <p className="px-3 py-4 text-center text-xs text-muted">ไม่มีรายชื่อให้เลือก</p>}
                      {helperCandidates.length > 0 && helperShown.length === 0 && <p className="px-3 py-4 text-center text-xs text-muted">ไม่พบ "{helperQuery}"</p>}
                    </div>,
                    document.body
                  )}
                  </div>
                </details>
                </div>

                <div className="space-y-4">
                {/* ✅ Safety checklist - ต้องติ๊กครบทั้ง 3 ข้อถึงจะปิดเคสได้ */}
                <div className={`rounded-lg border p-4 transition-colors ${allSafetyChecked ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-start gap-2">
                      {allSafetyChecked
                        ? <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                        : <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />}
                      <div>
                        <label className="block text-xs font-bold text-ink">
                          เช็คความปลอดภัยก่อนทำงาน <span className="text-rose-500">*</span>
                        </label>
                        <p className="text-xs text-ink-soft mt-0.5">เลือกผลให้ครบทั้ง 3 ข้อก่อนกดปิดเคส</p>
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold border ${allSafetyChecked ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-amber-100 text-amber-700 border-amber-200'}`}>
                      {SAFETY_CHECK_ITEMS.filter(i => safetyChecks[i.key] != null).length}/{SAFETY_CHECK_ITEMS.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {SAFETY_CHECK_ITEMS.map((item, idx) => (
                      <div
                        key={item.key}
                        className={`bg-surface border rounded-lg px-3 py-2.5 shadow-soft transition-colors ${safetyChecks[item.key] != null ? 'border-emerald-300' : 'border-line'}`}
                      >
                        <div className="min-w-0 mb-2">
                          <p className="text-xs font-bold text-ink">{idx + 1}. {item.label}</p>
                          <p className="text-xs text-muted mt-0.5">{item.hint}</p>
                        </div>
                        <div role="radiogroup" aria-label={item.label} className="grid grid-cols-3 gap-1.5">
                          {SAFETY_OPTIONS.map(opt => {
                            const selected = safetyChecks[item.key] === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => setSafetyChecks(prev => ({ ...prev, [item.key]: opt.value }))}
                                className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${selected ? opt.active : 'bg-surface border-line text-ink-soft hover:border-ink-soft'}`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stock item picker */}
                <div className="rounded-lg border border-line bg-paper p-4">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <label className="block text-xs font-bold text-ink-soft">อุปกรณ์ที่ใช้กับเคส <span className="text-muted font-normal">(ไม่บังคับ)</span></label>
                      <p className="text-xs text-muted mt-0.5">เลือกประเภทแล้วเลือกอุปกรณ์จากสต็อก หากมีการเบิกใช้</p>
                    </div>
                    {selectedStockItems.length > 0 && (
                      <span className="shrink-0 rounded-lg bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-700 border border-blue-200">
                        เลือกแล้ว {selectedStockItems.length} รายการ
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={openStockPicker}
                    className="w-full flex items-center justify-center gap-2 bg-surface border border-dashed border-line hover:border-ink hover:bg-paper rounded-lg py-2.5 text-xs font-semibold text-ink-soft hover:text-ink transition-colors shadow-soft"
                  >
                    <Paperclip className="w-4 h-4" /> เลือกอุปกรณ์จากสต็อก
                  </button>

                  {/* Selected items list */}
                  {selectedStockItems.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {selectedStockItems.map((item) => (
                        <div key={item.lineId} className="flex items-center gap-3 bg-surface border border-line rounded-lg px-3 py-2 shadow-soft">
                          <div className="w-8 h-8 rounded-lg bg-paper border border-line flex items-center justify-center shrink-0">
                            <Laptop className="w-4 h-4 text-muted" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-ink truncate">{item.productName}</p>
                            <p className="text-xs text-muted">{item.deviceType}{item.serialNumber ? ` • S/N: ${item.serialNumber} • ${item.fixedAssetCode}` : ''}</p>
                          </div>
                          {item.deviceType !== 'Asset' && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button type="button" aria-label={`ลดจำนวน ${item.productName}`} disabled={item.qty <= 1}
                                onClick={() => updateStockItemQty(item.lineId, item.qty - 1)}
                                className="w-7 h-7 flex items-center justify-center rounded-lg border border-line bg-paper text-ink-soft hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input type="number" min="1" value={item.qty}
                                onChange={(e) => updateStockItemQty(item.lineId, parseInt(e.target.value, 10) || 1)}
                                aria-label={`จำนวน ${item.productName}`}
                                className="w-12 bg-paper border border-line rounded-lg p-1 text-xs font-semibold text-center focus:outline-none focus:border-blue-500" />
                              <button type="button" aria-label={`เพิ่มจำนวน ${item.productName}`}
                                onClick={() => updateStockItemQty(item.lineId, item.qty + 1)}
                                className="w-7 h-7 flex items-center justify-center rounded-lg border border-line bg-paper text-ink-soft hover:bg-surface transition-colors">
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                          <button type="button" aria-label={`ลบ ${item.productName}${item.serialNumber ? ` S/N ${item.serialNumber}` : ''}`} onClick={() => removeStockItem(item.lineId)} className="text-muted hover:text-rose-600 transition-colors p-1">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                </div>
              </div>

            ) : commentMode === 'hold' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-ink-soft mb-1.5">
                    เหตุผลที่ต้อง Hold <span className="text-rose-500">*</span>
                  </label>
                  <textarea rows="3" value={holdReason} onChange={e => setHoldReason(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-3 text-sm text-ink-soft focus:bg-surface focus:outline-none focus:border-ink focus:ring-1 focus:ring-amber-500 resize-none transition-colors"
                    placeholder="เช่น รออะไหล่จาก vendor, รอ approve จาก manager..." />
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink-soft mb-1.5">
                    คาดว่าจะกลับมาดำเนินการได้
                  </label>
                  <input type="date" value={expectedAt} onChange={e => setExpectedAt(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-2.5 text-sm text-ink-soft focus:bg-surface focus:outline-none focus:border-ink transition-colors" />
                </div>
              </div>)
              : (

                <div>
                  <label className="block text-xs font-bold text-ink-soft mb-1.5">
                    {commentMode === 'reject' ? 'เหตุผลการปฏิเสธ (Required)' : 'ข้อความ (Message)'}
                  </label>
                  <textarea rows="4" value={commentText} onChange={(e) => setCommentText(e.target.value)}
                    className="w-full bg-paper border border-line rounded-lg p-3 text-sm text-ink-soft focus:bg-surface focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink resize-none transition-colors"
                    placeholder={commentMode === 'reject' ? "ระบุเหตุผลที่ไม่สามารถรับเคสได้..." : "พิมพ์ข้อความที่ต้องการแจ้ง..."} />
                </div>
              )}

            <div className="flex justify-end gap-3 mt-6 pt-5 border-t border-line">
              <button onClick={() => setCommentModalOpen(false)} className="px-5 py-2 rounded-lg text-sm font-semibold text-ink-soft bg-surface border border-line hover:bg-paper transition-colors shadow-soft">
                Cancel
              </button>
              <button
                onClick={() => openConfirm({
                  title: commentMode === 'close' ? 'Confirm ปิดเคส' : commentMode === 'reject' ? 'Confirm Reject' : 'Confirm Comment',
                  message: commentMode === 'close' ? `ยืนยันการปิดเคส ${selectedTicket.req_id}?\n(ตรวจความปลอดภัยแล้ว: ${SAFETY_CHECK_ITEMS.map(i => `${i.label} ${SAFETY_VALUE_TEXT[safetyChecks[i.key]]}`).join(', ')})` : commentMode === 'reject' ? `ยืนยันการปฏิเสธเคส ${selectedTicket.req_id}?` : 'บันทึกข้อความลงในระบบ?',
                  confirmLabel: commentMode === 'close' ? 'ปิดเคส' : commentMode === 'reject' ? 'Reject' : 'Save Comment',
                  onConfirm: handleSaveComment
                })}
                disabled={commentMode === 'close' && (!rootCause.trim() || !solution.trim() || !allSafetyChecked)}
                className={`px-6 py-2 rounded-lg text-sm font-semibold text-white transition-colors shadow-soft disabled:opacity-50 disabled:pointer-events-none
                  ${commentMode === 'close' ? 'bg-emerald-600 hover:bg-emerald-700' : commentMode === 'reject' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-ink hover:bg-ink-soft'}`}
              >
                {commentMode === 'close' ? 'Submit & Close' : commentMode === 'reject' ? 'Reject Ticket' : 'Post Comment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Item Picker Modal (two steps: device type -> products) */}
      {stockPickerOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={closeStockPicker}></div>
          <div className="relative bg-surface rounded-lg w-full max-w-2xl shadow-2xl z-[96] flex flex-col max-h-[85vh] animate-in zoom-in-95 overflow-hidden border border-line">

            {/* Header */}
            <div className="px-6 py-4 border-b border-line flex items-center justify-between shrink-0 bg-paper">
              <div className="flex items-center gap-3">
                {stockPickerStep === 'products' && (
                  <button type="button" onClick={backToTypeSelection} className="p-1.5 hover:bg-line rounded-lg border border-transparent hover:border-line transition-colors text-ink-soft">
                    <ChevronRight className="w-4 h-4 rotate-180" />
                  </button>
                )}
                <div>
                  <h3 className="text-base font-bold text-ink">
                    {stockPickerStep === 'type' ? 'เลือกประเภทอุปกรณ์' : selectedDeviceType?.Label}
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    {stockPickerStep === 'type' ? 'เลือกหมวดหมู่ก่อนเพื่อดูอุปกรณ์' : 'แตะเพื่อเพิ่มอุปกรณ์'}
                  </p>
                </div>
              </div>
              <button onClick={closeStockPicker} className="p-1.5 bg-surface border border-line hover:bg-paper rounded-lg transition-colors shadow-soft text-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 custom-scrollbar bg-surface">
              {stockPickerStep === 'type' ? (
                <>
                  <div className="relative mb-5">
                    <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={globalSearchQuery}
                      onChange={(e) => searchAllProducts(e.target.value)}
                      placeholder="ค้นหาอุปกรณ์ (ทุกหมวด)..."
                      className="w-full bg-surface border border-line rounded-lg pl-9 pr-3 py-2 text-sm text-ink-soft focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink transition-colors shadow-soft"
                    />
                  </div>

                  {globalSearchQuery.trim() ? (
                    // ── โหมดค้นหาข้ามหมวด ──
                    isSearchingGlobal ? (
                      <div className="flex items-center justify-center py-16 text-muted gap-2">
                        <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
                        <span className="text-xs font-bold">กำลังค้นหา...</span>
                      </div>
                    ) : globalSearchResults.length === 0 ? (
                      <p className="text-sm font-bold text-muted text-center py-16">ไม่พบอุปกรณ์</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {globalSearchResults.map((p) => {
                          const alreadyAdded = addedCountFor(p.ProductID) > 0 ? { qty: addedCountFor(p.ProductID) } : null;
                          return (
                            <button
                              key={p.ProductID}
                              type="button"
                              onClick={() => addStockItem(p)}
                              disabled={p.CurrentStock <= 0}
                              className="flex flex-col text-left bg-surface border border-line hover:border-ink-soft rounded-lg overflow-hidden transition-colors shadow-soft disabled:opacity-40 disabled:cursor-not-allowed relative"
                            >
                              {alreadyAdded && (
                                <span className="absolute top-2 right-2 z-10 bg-purple-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full shadow">
                                  ×{alreadyAdded.qty}
                                </span>
                              )}
                              <div className="w-full aspect-square bg-paper flex items-center justify-center overflow-hidden">
                                {p.ImageURL ? (
                                  <img src={encodeURI(`${STOCK_HOST}${p.ImageURL}`)} alt={p.ProductName}
                                    className="w-full h-full object-cover"
                                    onError={(e) => { e.target.onerror = null; e.target.style.display = 'none'; }} />
                                ) : (
                                  <Laptop className="w-8 h-8 text-slate-300" />
                                )}
                              </div>
                              <div className="p-2.5">
                                <p className="text-xs font-bold text-ink-soft truncate">{p.ProductName}</p>
                                <p className="text-xs text-muted mt-0.5">
                                  คงเหลือ {p.CurrentStock}
                                  {p.LastPrice != null ? ` • ฿${Number(p.LastPrice).toLocaleString('th-TH')}` : ''}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    // ── โหมดเลือกประเภท (ค่า default) ──
                    isLoadingDeviceTypes ? (
                      <div className="flex items-center justify-center py-16 text-muted gap-2">
                        <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
                        <span className="text-xs font-bold">กำลังโหลด...</span>
                      </div>
                    ) : stockDeviceTypes.length === 0 ? (
                      <p className="text-sm font-bold text-muted text-center py-16">ไม่พบประเภทอุปกรณ์</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {stockDeviceTypes.map((t) => (
                          <button
                            key={t.TypeId}
                            type="button"
                            onClick={() => selectDeviceType(t)}
                            className="flex flex-col items-center justify-center gap-2 bg-surface border border-line hover:border-ink-soft hover:bg-paper rounded-lg p-5 transition-colors shadow-soft"
                          >
                            <div className="w-12 h-12 rounded-lg bg-purple-50 border border-purple-100 flex items-center justify-center">
                              <Laptop className="w-5 h-5 text-purple-600" />
                            </div>
                            <span className="text-xs font-bold text-ink-soft text-center">{t.Label}</span>
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </>
              ) : (
                <>
                  <input
                    type="text"
                    value={productSearchInModal}
                    onChange={(e) => setProductSearchInModal(e.target.value)}
                    placeholder={`ค้นหาใน ${selectedDeviceType?.Label}...`}
                    className="w-full bg-surface border border-line rounded-lg p-3 text-sm font-medium text-ink-soft focus:outline-none focus:border-ink focus:ring-4 focus:ring-ink/10 transition-all mb-4"
                  />

                  {isLoadingStockProducts ? (
                    <div className="flex items-center justify-center py-16 text-muted gap-2">
                      <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
                      <span className="text-xs font-bold">กำลังโหลด...</span>
                    </div>
                  ) : visibleStockProducts.length === 0 ? (
                    <p className="text-sm font-bold text-muted text-center py-16">ไม่พบอุปกรณ์ในหมวดนี้</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {visibleStockProducts.map((p) => {
                        const alreadyAdded = addedCountFor(p.ProductID) > 0 ? { qty: addedCountFor(p.ProductID) } : null;
                        return (
                          <button
                            key={p.ProductID}
                            type="button"
                            onClick={() => addStockItem(p)}
                            disabled={p.CurrentStock <= 0}
                            className="flex flex-col text-left bg-surface border border-line hover:border-ink-soft rounded-lg overflow-hidden transition-colors shadow-soft disabled:opacity-40 disabled:cursor-not-allowed relative"
                          >
                            {alreadyAdded && (
                              <span className="absolute top-2 right-2 z-10 bg-purple-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full shadow">
                                ×{alreadyAdded.qty}
                              </span>
                            )}
                            <div className="w-full aspect-square bg-paper flex items-center justify-center overflow-hidden">
                              {p.ImageURL ? (
                                <img src={encodeURI(`${STOCK_HOST}${p.ImageURL}`)} alt={p.ProductName}
                                  className="w-full h-full object-cover"
                                  onError={(e) => { e.target.onerror = null; e.target.style.display = 'none'; }} />
                              ) : (
                                <Laptop className="w-8 h-8 text-slate-300" />
                              )}
                            </div>
                            <div className="p-2.5">
                              <p className="text-xs font-bold text-ink-soft truncate">{p.ProductName}</p>
                              <p className="text-xs text-muted mt-0.5">
                                คงเหลือ {p.CurrentStock}
                                {p.LastPrice != null ? ` • ฿${Number(p.LastPrice).toLocaleString('th-TH')}` : ''}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-line bg-surface flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-muted">
                {selectedStockItems.length > 0 ? `เลือกแล้ว ${selectedStockItems.length} รายการ` : 'ยังไม่ได้เลือกอุปกรณ์'}
              </span>
              <button type="button" onClick={closeStockPicker}
                className="px-6 py-2.5 rounded-lg text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-lg shadow-purple-500/30 active:scale-95 transition-all">
                เสร็จแล้ว
              </button>
            </div>
          </div>

          {/* Asset serial/code entry - overlays on top when an Asset-type item was just picked */}
          {assetPickerProduct && (
            <div className="fixed inset-0 z-[97] flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setAssetPickerProduct(null)}></div>
              <div className="relative bg-surface rounded-lg w-full max-w-sm shadow-2xl z-[98] p-6 animate-modal-pop">
                <p className="text-sm font-black text-ink mb-1">{assetPickerProduct.ProductName}</p>
                <p className="text-xs font-medium text-muted mb-4">ต้องระบุ Serial Number และรหัสครุภัณฑ์ก่อนเพิ่ม</p>
                <div className="space-y-2.5">
                  <input type="text" value={assetSerialInput} onChange={(e) => setAssetSerialInput(e.target.value)}
                    placeholder="Serial Number"
                    className="w-full bg-paper border border-line rounded-lg p-3 text-sm font-medium focus:outline-none focus:border-ink focus:bg-surface transition-all" />
                  <input type="text" value={assetCodeInput} onChange={(e) => setAssetCodeInput(e.target.value)}
                    placeholder="รหัสครุภัณฑ์ (เช่น CO24-001-05)"
                    className="w-full bg-paper border border-line rounded-lg p-3 text-sm font-medium focus:outline-none focus:border-ink focus:bg-surface transition-all" />
                </div>
                <div className="flex gap-2 justify-end mt-5">
                  <button type="button" onClick={() => setAssetPickerProduct(null)}
                    className="px-4 py-2.5 text-xs font-bold text-muted hover:bg-paper rounded-lg transition-colors">ยกเลิก</button>
                  <button type="button" onClick={confirmAddAssetItem}
                    disabled={!assetSerialInput.trim() || !assetCodeInput.trim()}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-amber-500 hover:bg-amber-600 rounded-lg disabled:opacity-40 transition-colors">เพิ่มอุปกรณ์</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(pendingAction)}
        title={pendingAction?.title}
        message={pendingAction?.message}
        confirmLabel={pendingAction?.confirmLabel}
        isLoading={isProcessingAction}
        onConfirm={executePendingAction}
        onCancel={closeConfirm}
      />

      {/* New Request Modal */}
      {isModalOpen && (
        <OpenTicketModal
          user={user}
          isSubmittingTicket={isSubmittingTicket}
          onClose={() => setIsModalOpen(false)}
          onSubmit={async (payload) => {
            if (isSubmittingRef.current) return;
            isSubmittingRef.current = true;
            setIsSubmittingTicket(true);
            try {
              await ticketAPI.createTicket(payload);
              showNotification('ส่งคำขอเรียบร้อยแล้ว', 'success');
              setIsModalOpen(false);
              fetchRequests();
            } catch (error) {
              showNotification('ส่งคำขอไม่สำเร็จ', 'error');
            } finally {
              isSubmittingRef.current = false;
              setIsSubmittingTicket(false);
            }
          }}
        />
      )}
    </div>
  );
}