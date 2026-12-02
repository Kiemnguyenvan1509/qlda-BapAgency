import React, { useState, useMemo } from 'react';
import {
  Printer,
  Plus,
  Search,
  Download,
  Award,
  CheckCircle2,
  Wallet,
  AlertTriangle,
  History,
  Trash2,
  Edit3,
  Loader2,
  Lock,
  Filter,
  X,
  Layers,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { PrintSupportJob, PrintSupportJobStatus, PrintSupportSettlement } from '../types/database';
import { exportToExcel, formatCurrency, formatDate, formatDateTime, getTodayISO } from '../lib/format';

type SupportTab = 'dashboard' | 'jobs' | 'fees' | 'performance' | 'settlements';

const JOB_STATUS_OPTIONS: PrintSupportJobStatus[] = [
  'Chờ tiếp nhận',
  'Đang thực hiện',
  'Chờ duyệt',
  'Yêu cầu chỉnh sửa',
  'Hoàn thành',
  'Đã đối soát tiền công',
];

const DEFAULT_CATEGORY_SUGGESTIONS = [
  'Card visit',
  'Decal',
  'Tem nhãn',
  'Tờ rơi',
  'Menu',
  'Catalogue',
  'Standee / Banner in',
  'Ấn phẩm in ấn khác',
];

export const PrintSupportPage: React.FC = () => {
  const {
    printSupportSchemaReady,
    printSupportRates,
    scopedPrintSupportJobs,
    scopedPrintSupportSettlements,
    employees,
    departments,
    teams,
    customers,
    roles,
    users,
    currentEmployee,
    currentRole,
    canAction,
    createPrintSupportRate,
    updatePrintSupportRate,
    deletePrintSupportRate,
    createPrintSupportJob,
    updatePrintSupportJob,
    deletePrintSupportJob,
    createPrintSupportSettlement,
    payPrintSupportSettlement,
  } = useErp();

  const roleCode = (currentRole?.code || currentEmployee?.role_code || 'super_admin').toLowerCase();
  const isAdmin = roleCode === 'super_admin' || roleCode === 'admin';
  const canCreateJob = canAction('print_support', 'create');
  const canEditJob = canAction('print_support', 'edit');
  const canDeleteJob = canAction('print_support', 'delete');
  const canCreateSettlement = canAction('print_support', 'approve');
  const canConfirmPayment = canAction('print_support', 'confirm_tx');
  const isManagerRole = ['super_admin', 'admin', 'director', 'dept_manager', 'team_leader'].includes(roleCode);

  const [tab, setTab] = useState<SupportTab>('dashboard');

  // Bộ lọc tổng quát
  const now = new Date();
  const [filterYear, setFilterYear] = useState<string>(String(now.getFullYear()));
  const [filterMonth, setFilterMonth] = useState<string>(String(now.getMonth() + 1));
  const [filterDeptId, setFilterDeptId] = useState<string>('all');
  const [filterTeamId, setFilterTeamId] = useState<string>('all');
  const [filterStaffId, setFilterStaffId] = useState<string>('all');

  // Bộ lọc riêng Tab 2 (Jobs)
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Chế độ thời gian Tab 4 (Hiệu suất Designer: Ngày / Tuần / Tháng)
  const [perfTimeRange, setPerfTimeRange] = useState<'today' | 'week' | 'period'>('period');

  // Thông báo thao tác
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Danh sách nhân sự Designer chuẩn từ Quản lý nhân sự
  const designerEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (e.work_status === 'Đã nghỉ việc') return false;
      const c = e.role_code?.toLowerCase() || '';
      if (c === 'designer') return true;
      const u = users.find((usr) => usr.employee_id === e.id);
      const r = roles.find((rl) => rl.id === u?.role_id);
      if (r?.code?.toLowerCase() === 'designer') return true;
      const pos = e.position?.toLowerCase() || '';
      return pos.includes('design') || pos.includes('thiết kế');
    });
  }, [employees, users, roles]);

  // Lọc Job theo Thời gian, Phòng ban, Nhóm, Nhân sự
  const filteredJobs = useMemo(() => {
    return scopedPrintSupportJobs.filter((j) => {
      const dStr = (j.received_date || j.created_at || '').slice(0, 10);
      if (filterYear !== 'all' && !dStr.startsWith(filterYear)) return false;
      if (filterMonth !== 'all' && Number(dStr.slice(5, 7)) !== Number(filterMonth)) return false;

      if (filterStaffId !== 'all' && j.designer_id !== filterStaffId) return false;
      if (filterDeptId !== 'all' || filterTeamId !== 'all') {
        const des = employees.find((e) => e.id === j.designer_id);
        if (filterDeptId !== 'all' && des?.department_id !== filterDeptId) return false;
        if (filterTeamId !== 'all' && des?.team_id !== filterTeamId) return false;
      }
      return true;
    });
  }, [scopedPrintSupportJobs, filterYear, filterMonth, filterDeptId, filterTeamId, filterStaffId, employees]);

  // Lọc Settlements khớp theo kỳ và nhân sự
  const filteredSettlements = useMemo(() => {
    return scopedPrintSupportSettlements.filter((s) => {
      if (filterYear !== 'all' && String(s.period_year) !== filterYear) return false;
      if (filterMonth !== 'all' && Number(s.period_month) !== Number(filterMonth)) return false;
      if (filterStaffId !== 'all' && s.designer_id !== filterStaffId) return false;
      if (filterDeptId !== 'all' || filterTeamId !== 'all') {
        const des = employees.find((e) => e.id === s.designer_id);
        if (filterDeptId !== 'all' && des?.department_id !== filterDeptId) return false;
        if (filterTeamId !== 'all' && des?.team_id !== filterTeamId) return false;
      }
      return true;
    });
  }, [scopedPrintSupportSettlements, filterYear, filterMonth, filterDeptId, filterTeamId, filterStaffId, employees]);

  // ======================== TÍNH TOÁN CHỈ SỐ DASHBOARD (MỤC 3.1) ========================
  const dashboardStats = useMemo(() => {
    const totalJobs = filteredJobs.length;
    const pendingJobs = filteredJobs.filter((j) => j.status === 'Chờ tiếp nhận').length;
    const inProgressJobs = filteredJobs.filter((j) =>
      ['Đang thực hiện', 'Chờ duyệt', 'Yêu cầu chỉnh sửa'].includes(j.status)
    ).length;
    const completedJobsList = filteredJobs.filter((j) =>
      ['Hoàn thành', 'Đã đối soát tiền công'].includes(j.status)
    );
    const completedJobs = completedJobsList.length;

    const totalQuantity = filteredJobs.reduce((s, j) => s + (Number(j.quantity) || 0), 0);
    const completedQuantity = completedJobsList.reduce((s, j) => s + (Number(j.quantity) || 0), 0);

    // Tiền công chỉ ghi nhận đúng 1 lần trên các job đã Hoàn thành hoặc Đã đối soát
    const totalFeeEarned = completedJobsList.reduce((s, j) => s + (Number(j.fee_amount) || 0), 0);
    const totalPaid = filteredSettlements.reduce((s, st) => s + (Number(st.paid_amount) || 0), 0);
    const totalUnpaid = Math.max(0, totalFeeEarned - totalPaid);

    // Xác định Designer có hiệu suất cao nhất trong kỳ
    const desPerfMap = new Map<
      string,
      { name: string; completed: number; qty: number; onTime: number; fee: number }
    >();
    const today = getTodayISO();
    for (const j of completedJobsList) {
      if (!j.designer_id) continue;
      const emp = employees.find((e) => e.id === j.designer_id);
      const cur = desPerfMap.get(j.designer_id) || {
        name: emp?.full_name || 'Designer',
        completed: 0,
        qty: 0,
        onTime: 0,
        fee: 0,
      };
      cur.completed += 1;
      cur.qty += Number(j.quantity) || 0;
      cur.fee += Number(j.fee_amount) || 0;
      const compDate = (j.completed_at || today).slice(0, 10);
      if (!j.deadline || compDate <= j.deadline) {
        cur.onTime += 1;
      }
      desPerfMap.set(j.designer_id, cur);
    }

    const sortedDesigners = Array.from(desPerfMap.values()).sort(
      (a, b) => b.completed - a.completed || b.qty - a.qty || b.onTime - a.onTime
    );
    const topDesigner = sortedDesigners[0] || null;

    // Thống kê theo Hạng mục thiết kế
    const categoryMap = new Map<string, { category: string; count: number; qty: number; fee: number }>();
    for (const j of filteredJobs) {
      const cat = j.category_name || 'Khác';
      const cur = categoryMap.get(cat) || { category: cat, count: 0, qty: 0, fee: 0 };
      cur.count += 1;
      cur.qty += Number(j.quantity) || 0;
      if (['Hoàn thành', 'Đã đối soát tiền công'].includes(j.status)) {
        cur.fee += Number(j.fee_amount) || 0;
      }
      categoryMap.set(cat, cur);
    }

    return {
      totalJobs,
      pendingJobs,
      inProgressJobs,
      completedJobs,
      totalQuantity,
      completedQuantity,
      totalFeeEarned,
      totalPaid,
      totalUnpaid,
      topDesigner,
      byCategory: Array.from(categoryMap.values()).sort((a, b) => b.count - a.count),
    };
  }, [filteredJobs, filteredSettlements, employees]);

  // ======================== TÍNH TOÁN HIỆU SUẤT DESIGNER (MỤC 3.4) ========================
  const designerPerformanceRows = useMemo(() => {
    const todayStr = getTodayISO();
    const weekAgoDate = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    const weekAgoStr = weekAgoDate.toISOString().slice(0, 10);

    const sourceJobs =
      perfTimeRange === 'period'
        ? filteredJobs
        : scopedPrintSupportJobs.filter((j) => {
            const dStr = (j.received_date || j.created_at || '').slice(0, 10);
            if (perfTimeRange === 'today') return dStr === todayStr;
            return dStr >= weekAgoStr && dStr <= todayStr;
          });

    return designerEmployees
      .filter((emp) => {
        if (filterStaffId !== 'all' && emp.id !== filterStaffId) return false;
        if (filterDeptId !== 'all' && emp.department_id !== filterDeptId) return false;
        if (filterTeamId !== 'all' && emp.team_id !== filterTeamId) return false;
        if (roleCode === 'designer' && currentEmployee && emp.id !== currentEmployee.id) return false;
        return true;
      })
      .map((emp) => {
        const empJobs = sourceJobs.filter((j) => j.designer_id === emp.id);
        const completedList = empJobs.filter((j) =>
          ['Hoàn thành', 'Đã đối soát tiền công'].includes(j.status)
        );
        const totalAssigned = empJobs.length;
        const totalCompleted = completedList.length;
        const totalProducts = completedList.reduce((s, j) => s + (Number(j.quantity) || 0), 0);

        let onTimeCount = 0;
        let totalHours = 0;
        let timedCount = 0;

        for (const j of completedList) {
          const compDate = (j.completed_at || todayStr).slice(0, 10);
          if (!j.deadline || compDate <= j.deadline) {
            onTimeCount += 1;
          }
          const startMs = Date.parse(j.started_at || j.created_at || '');
          const endMs = Date.parse(j.completed_at || '');
          if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
            totalHours += (endMs - startMs) / (1000 * 60 * 60);
            timedCount += 1;
          }
        }

        const revisedJobsCount = empJobs.filter((j) => (Number(j.revision_count) || 0) > 0).length;
        const avgHours = timedCount > 0 ? Number((totalHours / timedCount).toFixed(1)) : 0;
        const totalFee = completedList.reduce((s, j) => s + (Number(j.fee_amount) || 0), 0);
        const onTimeRate = totalCompleted > 0 ? Math.round((onTimeCount / totalCompleted) * 100) : 100;

        return {
          emp,
          totalAssigned,
          totalCompleted,
          totalProducts,
          onTimeCount,
          onTimeRate,
          revisedJobsCount,
          avgHours,
          totalFee,
        };
      })
      .sort((a, b) => b.totalCompleted - a.totalCompleted || b.totalProducts - a.totalProducts);
  }, [
    perfTimeRange,
    filteredJobs,
    scopedPrintSupportJobs,
    designerEmployees,
    filterStaffId,
    filterDeptId,
    filterTeamId,
    roleCode,
    currentEmployee,
  ]);

  // ======================== TỔNG HỢP TIỀN CÔNG THEO DESIGNER (MỤC 3.3) ========================
  const designerFeeSummary = useMemo(() => {
    return designerEmployees
      .filter((emp) => (roleCode === 'designer' && currentEmployee ? emp.id === currentEmployee.id : true))
      .map((emp) => {
        const empCompleted = filteredJobs.filter(
          (j) => j.designer_id === emp.id && ['Hoàn thành', 'Đã đối soát tiền công'].includes(j.status)
        );
        const unsettledJobs = empCompleted.filter((j) => j.status === 'Hoàn thành' && !j.settlement_id);
        const settledJobs = empCompleted.filter(
          (j) => j.status === 'Đã đối soát tiền công' || Boolean(j.settlement_id)
        );
        const totalEarned = empCompleted.reduce((s, j) => s + (Number(j.fee_amount) || 0), 0);
        const empSettlements = filteredSettlements.filter((st) => st.designer_id === emp.id);
        const paid = empSettlements.reduce((s, st) => s + (Number(st.paid_amount) || 0), 0);
        const unpaid = Math.max(0, totalEarned - paid);

        return {
          emp,
          unsettledCount: unsettledJobs.length,
          settledCount: settledJobs.length,
          totalEarned,
          paid,
          unpaid,
        };
      })
      .filter((r) => r.totalEarned > 0 || r.unsettledCount > 0 || r.paid > 0);
  }, [designerEmployees, filteredJobs, filteredSettlements, roleCode, currentEmployee]);

  // ======================== MODAL STATE: TẠO / SỬA JOB SUPPORT ========================
  const [showJobModal, setShowJobModal] = useState(false);
  const [editingJob, setEditingJob] = useState<PrintSupportJob | null>(null);
  const [viewingHistoryJob, setViewingHistoryJob] = useState<PrintSupportJob | null>(null);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const [updatingJobId, setUpdatingJobId] = useState<string | null>(null);

  const defaultRate = printSupportRates.find((r) => r.is_active) || printSupportRates[0];
  const [jobForm, setJobForm] = useState({
    received_date: getTodayISO(),
    print_order_code: '',
    customer_id: '',
    customer_name: '',
    rate_id: defaultRate?.id || '',
    category_name: defaultRate?.category_name || 'Card visit',
    description: '',
    designer_id: '',
    quantity: 1,
    unit_price: Number(defaultRate?.default_price || 50000),
    fee_amount: Number(defaultRate?.default_price || 50000),
    is_manual_fee: false,
    deadline: '',
    status: 'Chờ tiếp nhận' as PrintSupportJobStatus,
    notes: '',
  });

  const openCreateJobModal = () => {
    const r = printSupportRates.find((item) => item.is_active) || printSupportRates[0];
    setEditingJob(null);
    setJobForm({
      received_date: getTodayISO(),
      print_order_code: '',
      customer_id: '',
      customer_name: '',
      rate_id: r?.id || '',
      category_name: r?.category_name || 'Card visit',
      description: '',
      designer_id: designerEmployees[0]?.id || '',
      quantity: 1,
      unit_price: Number(r?.default_price || 50000),
      fee_amount: Number(r?.default_price || 50000),
      is_manual_fee: false,
      deadline: getTodayISO(),
      status: 'Chờ tiếp nhận',
      notes: '',
    });
    setShowJobModal(true);
  };

  const openEditJobModal = (job: PrintSupportJob) => {
    setEditingJob(job);
    setJobForm({
      received_date: job.received_date || getTodayISO(),
      print_order_code: job.print_order_code || '',
      customer_id: job.customer_id || '',
      customer_name: job.customer_name || '',
      rate_id: job.rate_id || '',
      category_name: job.category_name || 'Card visit',
      description: job.description || '',
      designer_id: job.designer_id || '',
      quantity: Number(job.quantity) || 1,
      unit_price: Number(job.unit_price) || 0,
      fee_amount: Number(job.fee_amount) || 0,
      is_manual_fee: Boolean(job.is_manual_fee),
      deadline: job.deadline || '',
      status: job.status,
      notes: job.notes || '',
    });
    setShowJobModal(true);
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingJob) return;
    setFeedback(null);
    setIsSavingJob(true);
    try {
      const computedFee = jobForm.is_manual_fee
        ? Math.max(0, Math.round(Number(jobForm.fee_amount) || 0))
        : Math.round((Number(jobForm.unit_price) || 0) * (Number(jobForm.quantity) || 1));

      const payload = {
        ...jobForm,
        customer_name: jobForm.customer_name.trim() || 'Khách lẻ in ấn',
        fee_amount: computedFee,
      };

      const res = editingJob
        ? await updatePrintSupportJob(editingJob.id, payload)
        : await createPrintSupportJob(payload);

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Không thể lưu công việc Support.' });
      } else {
        setFeedback({
          type: 'success',
          text: editingJob ? 'Đã cập nhật công việc Support thành công!' : 'Đã tạo công việc Support mới!',
        });
        setShowJobModal(false);
      }
    } finally {
      setIsSavingJob(false);
    }
  };

  // ======================== STATE: QUẢN LÝ ĐỊNH MỨC (TAB 3) ========================
  const [newRateForm, setNewRateForm] = useState({
    category_name: '',
    unit_label: 'Mẫu',
    default_price: 50000,
    description: '',
  });
  const [isSavingRate, setIsSavingRate] = useState(false);

  // ======================== STATE: ĐỐI SOÁT & THANH TOÁN (TAB 5) ========================
  const [settleDesignerId, setSettleDesignerId] = useState<string>('');
  const [settleMonth, setSettleMonth] = useState<number>(now.getMonth() + 1);
  const [settleYear, setSettleYear] = useState<number>(now.getFullYear());
  const [settleNotes, setSettleNotes] = useState<string>('');
  const [isCreatingSettlement, setIsCreatingSettlement] = useState(false);

  const [payingSettlement, setPayingSettlement] = useState<PrintSupportSettlement | null>(null);
  const [payAmountInput, setPayAmountInput] = useState<number>(0);
  const [payMethodInput, setPayMethodInput] = useState<string>('Chuyển khoản');
  const [payNoteInput, setPayNoteInput] = useState<string>('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);

  const previewEligibleSettleJobs = useMemo(() => {
    if (!settleDesignerId) return [];
    const prefix = `${settleYear}-${String(settleMonth).padStart(2, '0')}`;
    return scopedPrintSupportJobs.filter((j) => {
      if (j.designer_id !== settleDesignerId) return false;
      if (j.status !== 'Hoàn thành' || j.settlement_id) return false;
      const d = (j.completed_at || j.received_date || j.created_at || '').slice(0, 7);
      return d === prefix;
    });
  }, [scopedPrintSupportJobs, settleDesignerId, settleMonth, settleYear]);

  // Danh sách job hiển thị trên Tab 2 (kết hợp tìm kiếm & lọc trạng thái)
  const displayedJobs = useMemo(() => {
    return filteredJobs.filter((j) => {
      if (statusFilter !== 'all' && j.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchCode = j.job_code.toLowerCase().includes(q);
        const matchOrder = (j.print_order_code || '').toLowerCase().includes(q);
        const matchCust = (j.customer_name || '').toLowerCase().includes(q);
        const matchCat = (j.category_name || '').toLowerCase().includes(q);
        if (!matchCode && !matchOrder && !matchCust && !matchCat) return false;
      }
      return true;
    });
  }, [filteredJobs, statusFilter, searchTerm]);

  const statusBadgeClass = (st: PrintSupportJobStatus) => {
    switch (st) {
      case 'Chờ tiếp nhận':
        return 'bg-slate-100 text-slate-700';
      case 'Đang thực hiện':
        return 'bg-indigo-50 text-indigo-700';
      case 'Chờ duyệt':
        return 'bg-amber-50 text-amber-700';
      case 'Yêu cầu chỉnh sửa':
        return 'bg-rose-50 text-rose-700';
      case 'Hoàn thành':
        return 'bg-emerald-50 text-emerald-700';
      case 'Đã đối soát tiền công':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  };

  return (
    <div className="space-y-4">
      {/* Cảnh báo nếu chưa chạy file SQL khởi tạo bảng Phân hệ 13 */}
      {!printSupportSchemaReady && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-sm">
              Chưa khởi tạo bảng dữ liệu Phân hệ 13 trên Supabase
            </div>
            <p>
              Vui lòng mở file <code>supabase/migration_13_print_support.sql</code> trong mã nguồn, sao chép nội dung và nhấn{' '}
              <strong>Run</strong> trong mục <strong>SQL Editor</strong> trên Supabase Dashboard (hoàn toàn không ảnh hưởng 12 phân hệ hiện tại).
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="ml-4 font-bold underline cursor-pointer">
            Đóng
          </button>
        </div>
      )}

      {/* Thanh điều hướng 5 Tab & Bộ lọc tổng hợp */}
      <div className="bg-white rounded-2xl p-3 sm:p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 overflow-x-auto touch-scroll scrollbar-none pb-1 sm:pb-0">
            <button
              onClick={() => setTab('dashboard')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                tab === 'dashboard' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              1. Dashboard Support in ấn
            </button>
            <button
              onClick={() => setTab('jobs')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                tab === 'jobs' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              2. Danh sách công việc ({filteredJobs.length})
            </button>
            <button
              onClick={() => setTab('fees')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                tab === 'fees' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              3. Định mức & Tiền công Support
            </button>
            <button
              onClick={() => setTab('performance')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                tab === 'performance' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              4. Hiệu suất Designer
            </button>
            <button
              onClick={() => setTab('settlements')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                tab === 'settlements' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              5. Đối soát & Thanh toán ({filteredSettlements.length})
            </button>
          </div>

          {canCreateJob && (
            <button
              onClick={openCreateJobModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" /> Thêm Job Support
            </button>
          )}
        </div>

        {/* Bộ lọc Thời gian, Phòng ban, Nhóm, Nhân sự */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-500 font-semibold">
            <Filter className="w-3.5 h-3.5" /> Bộ lọc:
          </span>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
          >
            <option value="all">Tất cả năm</option>
            <option value="2026">Năm 2026</option>
            <option value="2025">Năm 2025</option>
          </select>
          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
          >
            <option value="all">Cả năm</option>
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={String(m)}>
                Tháng {m}
              </option>
            ))}
          </select>

          {roleCode !== 'designer' && (
            <>
              <select
                value={filterDeptId}
                onChange={(e) => setFilterDeptId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
              >
                <option value="all">Tất cả Phòng ban</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={filterTeamId}
                onChange={(e) => setFilterTeamId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
              >
                <option value="all">Tất cả Nhóm</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                value={filterStaffId}
                onChange={(e) => setFilterStaffId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
              >
                <option value="all">Tất cả Designer ({designerEmployees.length})</option>
                {designerEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* ======================== TAB 1: DASHBOARD SUPPORT IN ẤN (MỤC 3.1) ======================== */}
      {tab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Khối lượng công việc */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-500">Tổng Job Support</span>
                <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                  <Printer className="w-5 h-5" />
                </span>
              </div>
              <div className="text-2xl font-extrabold text-slate-900">{dashboardStats.totalJobs} job</div>
              <div className="grid grid-cols-3 gap-1 pt-2 border-t border-slate-100 text-[11px]">
                <div>
                  Chờ xử lý: <strong className="text-slate-800">{dashboardStats.pendingJobs}</strong>
                </div>
                <div>
                  Đang làm: <strong className="text-indigo-600">{dashboardStats.inProgressJobs}</strong>
                </div>
                <div>
                  Hoàn thành: <strong className="text-emerald-600">{dashboardStats.completedJobs}</strong>
                </div>
              </div>
            </div>

            {/* Card 2: Tổng sản lượng thiết kế */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-500">Tổng Sản Lượng Thiết Kế</span>
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <Layers className="w-5 h-5" />
                </span>
              </div>
              <div className="text-2xl font-extrabold text-emerald-700">
                {dashboardStats.completedQuantity} <span className="text-sm font-semibold">sản phẩm/mẫu</span>
              </div>
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
                Tổng sản lượng giao (kể cả đang làm): <strong>{dashboardStats.totalQuantity}</strong>
              </div>
            </div>

            {/* Card 3: Tiền công Support */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-500">Tiền Công Support Phát Sinh</span>
                <span className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <Wallet className="w-5 h-5" />
                </span>
              </div>
              <div className="text-2xl font-extrabold text-indigo-700">
                {formatCurrency(dashboardStats.totalFeeEarned)}
              </div>
              <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Đã thanh toán:</span>
                  <strong className="text-emerald-600">{formatCurrency(dashboardStats.totalPaid)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Chưa thanh toán:</span>
                  <strong className="text-rose-600">{formatCurrency(dashboardStats.totalUnpaid)}</strong>
                </div>
              </div>
            </div>

            {/* Card 4: Designer Hiệu suất cao nhất */}
            <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-amber-300">Designer Hiệu Suất Cao Nhất</span>
                <Award className="w-5 h-5 text-amber-400" />
              </div>
              {dashboardStats.topDesigner ? (
                <>
                  <div className="text-lg font-extrabold text-white truncate">
                    🏆 {dashboardStats.topDesigner.name}
                  </div>
                  <div className="pt-2 border-t border-slate-800 space-y-1 text-xs text-slate-300">
                    <div>
                      Hoàn thành: <strong className="text-emerald-400">{dashboardStats.topDesigner.completed} job</strong> •{' '}
                      <strong>{dashboardStats.topDesigner.qty} mẫu</strong>
                    </div>
                    <div>
                      Tiền công: <strong className="text-amber-300">{formatCurrency(dashboardStats.topDesigner.fee)}</strong>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-4 text-xs text-slate-400">Chưa có job hoàn thành trong kỳ lọc</div>
              )}
            </div>
          </div>

          {/* Thống kê theo hạng mục in ấn */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-800">
              Thống kê Sản lượng & Chi phí Support theo Hạng mục thiết kế
            </div>
            <div className="overflow-x-auto touch-scroll">
              <table className="w-full text-xs text-left min-w-[600px]">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Hạng mục thiết kế in ấn</th>
                    <th className="px-4 py-3 text-center">Tổng số Job</th>
                    <th className="px-4 py-3 text-center">Tổng số lượng sản phẩm</th>
                    <th className="px-4 py-3 text-right">Tổng tiền công phát sinh (Job hoàn thành)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {dashboardStats.byCategory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                        Chưa có dữ liệu công việc Support in ấn trong kỳ đang chọn
                      </td>
                    </tr>
                  ) : (
                    dashboardStats.byCategory.map((c) => (
                      <tr key={c.category} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-bold text-slate-900">{c.category}</td>
                        <td className="px-4 py-3 text-center font-semibold">{c.count}</td>
                        <td className="px-4 py-3 text-center">{c.qty}</td>
                        <td className="px-4 py-3 text-right font-bold text-indigo-700">{formatCurrency(c.fee)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================== TAB 2: DANH SÁCH CÔNG VIỆC SUPPORT (MỤC 3.2) ======================== */}
      {tab === 'jobs' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm theo Mã job, Mã đơn in, Khách hàng, Hạng mục..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-medium"
              >
                <option value="all">Tất cả trạng thái</option>
                {JOB_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <button
                onClick={() =>
                  exportToExcel(
                    displayedJobs.map((j) => {
                      const des = employees.find((e) => e.id === j.designer_id);
                      return {
                        'Mã Job Support': j.job_code,
                        'Ngày tiếp nhận': j.received_date,
                        'Mã đơn in liên quan': j.print_order_code || '',
                        'Khách hàng': j.customer_name,
                        'Hạng mục thiết kế': j.category_name,
                        'Mô tả yêu cầu': j.description || '',
                        'Designer phụ trách': des?.full_name || '',
                        'Số lượng': j.quantity,
                        'Đơn giá định mức': j.unit_price,
                        'Tiền công được tính': j.fee_amount,
                        Deadline: j.deadline || '',
                        'Trạng thái': j.status,
                        'Số lần sửa': j.revision_count,
                        'Ghi chú': j.notes || '',
                      };
                    }),
                    'Danh_Sach_Job_Support_In_An'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Xuất Excel
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto touch-scroll">
              <table className="w-full text-xs text-left min-w-[980px]">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-3">Mã Job / Ngày</th>
                    <th className="px-3 py-3">Đơn in & Khách hàng</th>
                    <th className="px-3 py-3">Hạng mục & Yêu cầu</th>
                    <th className="px-3 py-3">Designer phụ trách</th>
                    <th className="px-3 py-3 text-center">SL SP</th>
                    <th className="px-3 py-3 text-right">Tiền công Job</th>
                    <th className="px-3 py-3">Deadline</th>
                    <th className="px-3 py-3">Trạng thái xử lý</th>
                    <th className="px-3 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayedJobs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                        Chưa có công việc Support in ấn nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    displayedJobs.map((job) => {
                      const des = employees.find((e) => e.id === job.designer_id);
                      const isSettled = job.status === 'Đã đối soát tiền công' || Boolean(job.settlement_id);
                      const canChangeThisStatus =
                        !isSettled &&
                        canEditJob &&
                        (isManagerRole || (currentEmployee && job.designer_id === currentEmployee.id));

                      return (
                        <tr key={job.id} className="hover:bg-slate-50">
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="font-mono font-bold text-indigo-600">{job.job_code}</div>
                            <div className="text-[11px] text-slate-500">{formatDate(job.received_date)}</div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-bold text-slate-900">{job.customer_name}</div>
                            {job.print_order_code && (
                              <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                                Đơn in: {job.print_order_code}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 max-w-[240px]">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                              {job.category_name}
                            </span>
                            {job.description && (
                              <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">{job.description}</div>
                            )}
                            {job.notes && (
                              <div className="text-[11px] text-amber-700 mt-0.5 italic">Ghi chú: {job.notes}</div>
                            )}
                          </td>
                          <td className="px-3 py-3 font-semibold text-emerald-800">
                            {des?.full_name || 'Chưa phân công'}
                          </td>
                          <td className="px-3 py-3 text-center font-bold">{job.quantity}</td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <div className="font-bold text-indigo-700">{formatCurrency(job.fee_amount)}</div>
                            <div className="text-[10px] text-slate-400">
                              {job.is_manual_fee ? 'Giá đặc biệt' : `${formatCurrency(job.unit_price)} / ĐV`}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div>{formatDate(job.deadline)}</div>
                            {job.revision_count > 0 && (
                              <span className="text-[10px] text-rose-600 font-semibold">
                                Sửa {job.revision_count} lần
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {canChangeThisStatus ? (
                              <select
                                disabled={updatingJobId === job.id}
                                value={job.status}
                                onChange={async (e) => {
                                  const nextStatus = e.target.value as PrintSupportJobStatus;
                                  setUpdatingJobId(job.id);
                                  try {
                                    const res = await updatePrintSupportJob(job.id, { status: nextStatus });
                                    if (!res.ok) {
                                      setFeedback({ type: 'error', text: res.error || 'Lỗi cập nhật trạng thái' });
                                    }
                                  } finally {
                                    setUpdatingJobId(null);
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer ${statusBadgeClass(
                                  job.status
                                )}`}
                              >
                                {JOB_STATUS_OPTIONS.filter((s) => s !== 'Đã đối soát tiền công').map((st) => (
                                  <option key={st} value={st} className="bg-white text-slate-900">
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${statusBadgeClass(
                                  job.status
                                )}`}
                              >
                                {isSettled && <Lock className="w-3 h-3" />}
                                {job.status}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap space-x-1">
                            <button
                              title="Xem lịch sử thay đổi"
                              onClick={() => setViewingHistoryJob(job)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {isManagerRole && !isSettled && (
                              <button
                                title="Chỉnh sửa job"
                                onClick={() => openEditJobModal(job)}
                                className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {canDeleteJob && !isSettled && (
                              <button
                                title="Xóa job"
                                onClick={async () => {
                                  if (!window.confirm(`Xác nhận xóa công việc "${job.job_code}"?`)) return;
                                  const res = await deletePrintSupportJob(job.id);
                                  if (!res.ok) {
                                    setFeedback({ type: 'error', text: res.error || 'Không thể xóa job.' });
                                  }
                                }}
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================== TAB 3: ĐỊNH MỨC & TIỀN CÔNG SUPPORT (MỤC 3.3) ======================== */}
      {tab === 'fees' && (
        <div className="space-y-6">
          {/* Tổng hợp tiền công theo Designer */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong className="text-indigo-950">
                Tổng Hợp Tiền Công Support Theo Designer (Tách riêng với tiền công dự án thông thường)
              </strong>
              <span className="text-[11px] text-indigo-700">
                * Chỉ tính 1 lần duy nhất cho các Job đạt trạng thái Hoàn thành / Đã đối soát
              </span>
            </div>
            <div className="overflow-x-auto touch-scroll">
              <table className="w-full text-xs text-left min-w-[720px]">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Designer</th>
                    <th className="px-4 py-3 text-center">Job Hoàn thành (Chờ đối soát)</th>
                    <th className="px-4 py-3 text-center">Job Đã đối soát</th>
                    <th className="px-4 py-3 text-right">Tổng tiền công phát sinh</th>
                    <th className="px-4 py-3 text-right">Đã thanh toán</th>
                    <th className="px-4 py-3 text-right">Công nợ chưa thanh toán</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {designerFeeSummary.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Chưa có dữ liệu tiền công Support phát sinh trong kỳ lọc.
                      </td>
                    </tr>
                  ) : (
                    designerFeeSummary.map((row) => (
                      <tr key={row.emp.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-bold">
                          [{row.emp.employee_code}] {row.emp.full_name}
                        </td>
                        <td className="px-4 py-3 text-center font-semibold text-amber-700">{row.unsettledCount}</td>
                        <td className="px-4 py-3 text-center font-semibold text-purple-700">{row.settledCount}</td>
                        <td className="px-4 py-3 text-right font-bold text-indigo-700">
                          {formatCurrency(row.totalEarned)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                          {formatCurrency(row.paid)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-rose-600">
                          {formatCurrency(row.unpaid)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bảng Định mức Tiền công theo từng Hạng mục */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-sm text-slate-900">
                  Bảng Định Mức Tiền Công Theo Từng Loại Hạng Mục Thiết Kế Support
                </h4>
                <p className="text-[11px] text-slate-500">
                  Khi tạo Job mới, hệ thống tự nhân Đơn giá định mức × Số lượng sản phẩm/mẫu.{' '}
                  {isAdmin ? 'Admin có thể thêm hoặc điều chỉnh trực tiếp đơn giá bên dưới.' : 'Chỉ Super Admin / Admin được điều chỉnh định mức.'}
                </p>
              </div>
            </div>

            {isAdmin && (
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  type="text"
                  value={newRateForm.category_name}
                  onChange={(e) => setNewRateForm({ ...newRateForm, category_name: e.target.value })}
                  placeholder="Tên hạng mục (VD: Bao thư)..."
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="text"
                  value={newRateForm.unit_label}
                  onChange={(e) => setNewRateForm({ ...newRateForm, unit_label: e.target.value })}
                  placeholder="Đơn vị (Mẫu / Mặt / Trang)"
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={newRateForm.default_price || ''}
                  onChange={(e) => setNewRateForm({ ...newRateForm, default_price: Number(e.target.value) })}
                  placeholder="Đơn giá định mức (VNĐ)"
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold"
                />
                <input
                  type="text"
                  value={newRateForm.description}
                  onChange={(e) => setNewRateForm({ ...newRateForm, description: e.target.value })}
                  placeholder="Mô tả quy cách..."
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                />
                <button
                  disabled={isSavingRate}
                  onClick={async () => {
                    if (!newRateForm.category_name.trim() || isSavingRate) return;
                    setIsSavingRate(true);
                    try {
                      const res = await createPrintSupportRate(newRateForm);
                      if (!res.ok) {
                        setFeedback({ type: 'error', text: res.error || 'Không thể thêm định mức.' });
                      } else {
                        setNewRateForm({ category_name: '', unit_label: 'Mẫu', default_price: 50000, description: '' });
                      }
                    } finally {
                      setIsSavingRate(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingRate ? 'Đang lưu...' : '+ Thêm định mức'}
                </button>
              </div>
            )}

            <div className="overflow-x-auto touch-scroll border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left min-w-[650px]">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Mã</th>
                    <th className="px-4 py-2.5">Hạng mục thiết kế</th>
                    <th className="px-4 py-2.5">Đơn vị tính</th>
                    <th className="px-4 py-2.5 text-right">Đơn giá tiền công định mức</th>
                    <th className="px-4 py-2.5">Mô tả</th>
                    {isAdmin && <th className="px-4 py-2.5 text-right">Thao tác</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {printSupportRates.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-indigo-600 font-bold">{r.code}</td>
                      <td className="px-4 py-2.5 font-bold text-slate-900">{r.category_name}</td>
                      <td className="px-4 py-2.5">{r.unit_label}</td>
                      <td className="px-4 py-2.5 text-right">
                        {isAdmin ? (
                          <input
                            type="number"
                            defaultValue={r.default_price}
                            onBlur={(e) => {
                              const nextPrice = Number(e.target.value) || 0;
                              if (nextPrice !== Number(r.default_price)) {
                                updatePrintSupportRate(r.id, { default_price: nextPrice });
                              }
                            }}
                            className="w-28 px-2 py-1 text-right rounded border border-slate-300 font-bold text-indigo-700"
                          />
                        ) : (
                          <strong className="text-indigo-700">{formatCurrency(r.default_price)}</strong>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">{r.description || '—'}</td>
                      {isAdmin && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Xóa định mức "${r.category_name}"?`)) return;
                              await deletePrintSupportRate(r.id);
                            }}
                            className="p-1.5 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================== TAB 4: THEO DÕI HIỆU SUẤT DESIGNER (MỤC 3.4) ======================== */}
      {tab === 'performance' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700">Chu kỳ đánh giá hiệu suất:</span>
              <button
                onClick={() => setPerfTimeRange('today')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  perfTimeRange === 'today' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Theo Ngày (Hôm nay)
              </button>
              <button
                onClick={() => setPerfTimeRange('week')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  perfTimeRange === 'week' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Theo Tuần (7 ngày qua)
              </button>
              <button
                onClick={() => setPerfTimeRange('period')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  perfTimeRange === 'period' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Theo Tháng / Kỳ lọc
              </button>
            </div>

            <button
              onClick={() =>
                exportToExcel(
                  designerPerformanceRows.map((r) => ({
                    'Mã NV': r.emp.employee_code,
                    Designer: r.emp.full_name,
                    'Tổng Job được giao': r.totalAssigned,
                    'Tổng Job hoàn thành': r.totalCompleted,
                    'Tổng sản phẩm đã hỗ trợ': r.totalProducts,
                    'Job đúng deadline': r.onTimeCount,
                    'Tỷ lệ đúng hạn (%)': r.onTimeRate,
                    'Số Job cần chỉnh sửa': r.revisedJobsCount,
                    'Thời gian xử lý TB (giờ)': r.avgHours,
                    'Tổng tiền công phát sinh': r.totalFee,
                  })),
                  'Bao_Cao_Hieu_Suat_Designer_Support'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Xuất Excel Hiệu Suất
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto touch-scroll">
              <table className="w-full text-xs text-left min-w-[880px]">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Hạng & Nhân sự Designer</th>
                    <th className="px-4 py-3 text-center">Tổng Job giao</th>
                    <th className="px-4 py-3 text-center">Job hoàn thành</th>
                    <th className="px-4 py-3 text-center">Tổng sản phẩm hỗ trợ</th>
                    <th className="px-4 py-3 text-center">Đúng Deadline</th>
                    <th className="px-4 py-3 text-center">Job cần chỉnh sửa</th>
                    <th className="px-4 py-3 text-center">TG xử lý TB</th>
                    <th className="px-4 py-3 text-right">Tổng tiền công phát sinh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {designerPerformanceRows.map((row, idx) => (
                    <tr key={row.emp.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] mr-2">
                          {idx + 1}
                        </span>
                        [{row.emp.employee_code}] {row.emp.full_name}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold">{row.totalAssigned}</td>
                      <td className="px-4 py-3 text-center font-bold text-emerald-700">{row.totalCompleted}</td>
                      <td className="px-4 py-3 text-center font-bold text-indigo-700">{row.totalProducts}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-semibold text-emerald-700">{row.onTimeCount}</span>{' '}
                        <span className="text-[11px] text-slate-500">({row.onTimeRate}%)</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {row.revisedJobsCount > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-600 font-bold">
                            {row.revisedJobsCount} job
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center font-medium">
                        {row.avgHours > 0 ? `${row.avgHours} giờ` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-700">
                        {formatCurrency(row.totalFee)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================== TAB 5: ĐỐI SOÁT & THANH TOÁN TIỀN CÔNG (MỤC 3.5) ======================== */}
      {tab === 'settlements' && (
        <div className="space-y-6">
          {canCreateSettlement && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 text-xs">
              <div>
                <h4 className="font-bold text-sm text-slate-900">
                  Lập Phiếu Đối Soát Tiền Công Support Theo Kỳ
                </h4>
                <p className="text-[11px] text-slate-500">
                  Gom toàn bộ các Job đã <strong>Hoàn thành</strong> (chưa đối soát) của Designer trong kỳ, tự động khóa trạng thái sang{' '}
                  <strong>Đã đối soát tiền công</strong> và đồng bộ 1 lần duy nhất sang Chi phí nhân sự.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <select
                  value={settleDesignerId}
                  onChange={(e) => setSettleDesignerId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="">-- Chọn Designer đối soát --</option>
                  {designerEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      [{emp.employee_code}] {emp.full_name}
                    </option>
                  ))}
                </select>
                <select
                  value={settleMonth}
                  onChange={(e) => setSettleMonth(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      Kỳ Tháng {m}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={settleYear}
                  onChange={(e) => setSettleYear(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  placeholder="Ghi chú đối soát..."
                  className="px-3 py-2 rounded-xl border border-slate-300"
                />
                <button
                  disabled={isCreatingSettlement || !settleDesignerId}
                  onClick={async () => {
                    if (!settleDesignerId || isCreatingSettlement) return;
                    setFeedback(null);
                    setIsCreatingSettlement(true);
                    try {
                      const res = await createPrintSupportSettlement({
                        designer_id: settleDesignerId,
                        period_month: settleMonth,
                        period_year: settleYear,
                        notes: settleNotes,
                      });
                      if (!res.ok) {
                        setFeedback({ type: 'error', text: res.error || 'Không thể lập đối soát.' });
                      } else {
                        setFeedback({
                          type: 'success',
                          text: 'Đã lập phiếu đối soát, khóa các job liên quan và đồng bộ sang Chi phí nhân sự!',
                        });
                        setSettleNotes('');
                      }
                    } finally {
                      setIsCreatingSettlement(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isCreatingSettlement ? 'Đang chốt...' : 'Chốt đối soát kỳ'}
                </button>
              </div>

              {settleDesignerId && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Số job <strong>Hoàn thành</strong> chờ đối soát trong T{settleMonth}/{settleYear}:{' '}
                    <strong className="text-indigo-700">{previewEligibleSettleJobs.length} job</strong>
                  </span>
                  <span>
                    Tổng tiền công sẽ chốt:{' '}
                    <strong className="text-indigo-700">
                      {formatCurrency(
                        previewEligibleSettleJobs.reduce((s, j) => s + (Number(j.fee_amount) || 0), 0)
                      )}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto touch-scroll">
              <table className="w-full text-xs text-left min-w-[850px]">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Mã đối soát</th>
                    <th className="px-4 py-3">Designer</th>
                    <th className="px-4 py-3 text-center">Kỳ thanh toán</th>
                    <th className="px-4 py-3 text-center">Số Job HT</th>
                    <th className="px-4 py-3 text-right">Tổng tiền công</th>
                    <th className="px-4 py-3 text-right">Đã thanh toán</th>
                    <th className="px-4 py-3 text-right">Số còn lại</th>
                    <th className="px-4 py-3">Trạng thái TT</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredSettlements.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        Chưa có phiếu đối soát tiền công Support nào trong kỳ đang chọn.
                      </td>
                    </tr>
                  ) : (
                    filteredSettlements.map((st) => {
                      const des = employees.find((e) => e.id === st.designer_id);
                      return (
                        <tr key={st.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-bold text-indigo-600">{st.settlement_code}</td>
                          <td className="px-4 py-3 font-bold">{des?.full_name || 'Designer'}</td>
                          <td className="px-4 py-3 text-center font-semibold">
                            T{st.period_month}/{st.period_year}
                          </td>
                          <td className="px-4 py-3 text-center font-bold">
                            {st.total_jobs} ({st.total_quantity} mẫu)
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-slate-900">
                            {formatCurrency(st.total_fee_amount)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                            {formatCurrency(st.paid_amount)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-rose-600">
                            {formatCurrency(st.remaining_amount)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                st.payment_status === 'Đã thanh toán'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : st.payment_status === 'Thanh toán một phần'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {st.payment_status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {canConfirmPayment && Number(st.remaining_amount) > 0 && (
                              <button
                                onClick={() => {
                                  setPayingSettlement(st);
                                  setPayAmountInput(Number(st.remaining_amount) || 0);
                                  setPayMethodInput('Chuyển khoản');
                                  setPayNoteInput('');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Xác nhận TT
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================== MODAL THÊM / SỬA JOB SUPPORT ======================== */}
      {showJobModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm sm:text-base">
                {editingJob ? `Chỉnh sửa Job Support: ${editingJob.job_code}` : 'Tạo Công Việc Support In Ấn Mới'}
              </h3>
              <button onClick={() => setShowJobModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveJob} className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày tiếp nhận *</label>
                  <input
                    type="date"
                    required
                    value={jobForm.received_date}
                    onChange={(e) => setJobForm({ ...jobForm, received_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã đơn hàng in ấn liên quan</label>
                  <input
                    type="text"
                    value={jobForm.print_order_code}
                    onChange={(e) => setJobForm({ ...jobForm, print_order_code: e.target.value })}
                    placeholder="VD: IN-2612-001 (nếu có)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chọn Khách hàng có sẵn (Tùy chọn)</label>
                  <select
                    value={jobForm.customer_id}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const found = customers.find((c) => c.id === cid);
                      setJobForm({
                        ...jobForm,
                        customer_id: cid,
                        customer_name: found ? found.name : jobForm.customer_name,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">-- Hoặc nhập tên khách bên cạnh --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.customer_code}] {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tên khách hàng *</label>
                  <input
                    type="text"
                    required
                    value={jobForm.customer_name}
                    onChange={(e) => setJobForm({ ...jobForm, customer_name: e.target.value })}
                    placeholder="Nhập tên khách hàng in ấn..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hạng mục thiết kế *</label>
                  {printSupportRates.length > 0 ? (
                    <select
                      value={jobForm.rate_id}
                      onChange={(e) => {
                        const rid = e.target.value;
                        const matched = printSupportRates.find((r) => r.id === rid);
                        const nextUnitPrice = matched ? Number(matched.default_price) : jobForm.unit_price;
                        setJobForm({
                          ...jobForm,
                          rate_id: rid,
                          category_name: matched ? matched.category_name : jobForm.category_name,
                          unit_price: nextUnitPrice,
                          fee_amount: jobForm.is_manual_fee
                            ? jobForm.fee_amount
                            : Math.round(nextUnitPrice * (Number(jobForm.quantity) || 1)),
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                    >
                      {printSupportRates.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.category_name} ({formatCurrency(r.default_price)} / {r.unit_label})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={jobForm.category_name}
                      onChange={(e) => setJobForm({ ...jobForm, category_name: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    >
                      {DEFAULT_CATEGORY_SUGGESTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Designer phụ trách *</label>
                  <select
                    required
                    value={jobForm.designer_id}
                    onChange={(e) => setJobForm({ ...jobForm, designer_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    <option value="">-- Chọn Designer ({designerEmployees.length}) --</option>
                    {designerEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        [{emp.employee_code}] {emp.full_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số lượng sản phẩm / mẫu *</label>
                  <input
                    type="number"
                    min={0.5}
                    step="0.5"
                    required
                    value={jobForm.quantity || ''}
                    onChange={(e) => {
                      const qty = Number(e.target.value) || 0;
                      setJobForm({
                        ...jobForm,
                        quantity: qty,
                        fee_amount: jobForm.is_manual_fee
                          ? jobForm.fee_amount
                          : Math.round((Number(jobForm.unit_price) || 0) * qty),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">Tiền công tính cho Job (VNĐ)</label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-indigo-600 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={jobForm.is_manual_fee}
                        onChange={(e) => {
                          const manual = e.target.checked;
                          setJobForm({
                            ...jobForm,
                            is_manual_fee: manual,
                            fee_amount: manual
                              ? jobForm.fee_amount
                              : Math.round((Number(jobForm.unit_price) || 0) * (Number(jobForm.quantity) || 1)),
                          });
                        }}
                      />
                      Sửa tay giá đặc biệt
                    </label>
                  </div>
                  <input
                    type="number"
                    min={0}
                    disabled={!jobForm.is_manual_fee}
                    value={
                      jobForm.is_manual_fee
                        ? jobForm.fee_amount || ''
                        : Math.round((Number(jobForm.unit_price) || 0) * (Number(jobForm.quantity) || 1))
                    }
                    onChange={(e) => setJobForm({ ...jobForm, fee_amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-extrabold text-indigo-700 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={jobForm.deadline}
                    onChange={(e) => setJobForm({ ...jobForm, deadline: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Trạng thái xử lý</label>
                  <select
                    value={jobForm.status}
                    onChange={(e) => setJobForm({ ...jobForm, status: e.target.value as PrintSupportJobStatus })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    {JOB_STATUS_OPTIONS.filter((s) => s !== 'Đã đối soát tiền công').map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Mô tả yêu cầu công việc</label>
                  <textarea
                    rows={2}
                    value={jobForm.description}
                    onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                    placeholder="Kích thước, quy cách bình file, cán màng, bế..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                  <input
                    type="text"
                    value={jobForm.notes}
                    onChange={(e) => setJobForm({ ...jobForm, notes: e.target.value })}
                    placeholder="Link file in hoặc lưu ý thêm..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowJobModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingJob}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingJob && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingJob ? 'Lưu cập nhật' : 'Tạo Job Support'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================== MODAL XEM LỊCH SỬ THAY ĐỔI JOB ======================== */}
      {viewingHistoryJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm">
                Lịch sử thao tác: {viewingHistoryJob.job_code} ({viewingHistoryJob.category_name})
              </h3>
              <button onClick={() => setViewingHistoryJob(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-80 overflow-y-auto space-y-3 text-xs">
              {(viewingHistoryJob.activity_log || []).length === 0 ? (
                <div className="text-center text-slate-400 py-4">Chưa có lịch sử ghi nhận</div>
              ) : (
                viewingHistoryJob.activity_log.map((item, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{item.action}</span>
                      <span className="text-[11px] text-slate-400">{formatDateTime(item.at)}</span>
                    </div>
                    <div className="text-slate-600">Người thao tác: <strong>{item.actor}</strong></div>
                    {item.detail && <div className="text-indigo-700">{item.detail}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================== MODAL XÁC NHẬN THANH TOÁN ĐỐI SOÁT ======================== */}
      {payingSettlement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm">
                Xác nhận Thanh toán: {payingSettlement.settlement_code}
              </h3>
              <button onClick={() => setPayingSettlement(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex justify-between">
                  <span>Tổng tiền công đối soát:</span>
                  <strong>{formatCurrency(payingSettlement.total_fee_amount)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Số còn lại cần thanh toán:</span>
                  <strong className="text-rose-600">{formatCurrency(payingSettlement.remaining_amount)}</strong>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Số tiền thanh toán đợt này (VNĐ) *</label>
                <input
                  type="number"
                  min={1}
                  max={Number(payingSettlement.remaining_amount)}
                  value={payAmountInput || ''}
                  onChange={(e) => setPayAmountInput(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-emerald-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phương thức thanh toán</label>
                <select
                  value={payMethodInput}
                  onChange={(e) => setPayMethodInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="Chuyển khoản">Chuyển khoản</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Ghi chú / Mã giao dịch</label>
                <input
                  type="text"
                  value={payNoteInput}
                  onChange={(e) => setPayNoteInput(e.target.value)}
                  placeholder="VD: UNC Vietcombank thanh toán công Support..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              {Array.isArray(payingSettlement.payment_history) && payingSettlement.payment_history.length > 0 && (
                <div className="border-t pt-3 space-y-1.5">
                  <div className="font-bold text-slate-600">Lịch sử đã thanh toán:</div>
                  {payingSettlement.payment_history.map((h, i) => (
                    <div key={i} className="flex justify-between text-[11px] text-slate-600">
                      <span>
                        {formatDateTime(h.paid_at)} ({h.method})
                      </span>
                      <strong className="text-emerald-700">{formatCurrency(h.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  onClick={() => setPayingSettlement(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  disabled={isSubmittingPay}
                  onClick={async () => {
                    if (isSubmittingPay) return;
                    setIsSubmittingPay(true);
                    try {
                      const res = await payPrintSupportSettlement(payingSettlement.id, {
                        amount: payAmountInput,
                        method: payMethodInput,
                        note: payNoteInput,
                      });
                      if (!res.ok) {
                        setFeedback({ type: 'error', text: res.error || 'Lỗi xác nhận thanh toán.' });
                      } else {
                        setFeedback({ type: 'success', text: 'Đã xác nhận thanh toán tiền công Support!' });
                        setPayingSettlement(null);
                      }
                    } finally {
                      setIsSubmittingPay(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingPay && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Xác nhận đã chi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
