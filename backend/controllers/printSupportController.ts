import { Request, Response } from 'express';
import { PrintSupportModel } from '../models/PrintSupportModel';
import { HrModel } from '../models/HrModel';
import { FinanceModel } from '../models/FinanceModel';
import { SystemModel } from '../models/SystemModel';
import { generateSeqCode, getTodayISO } from '../utils/helpers';

interface ActorRoleInfo {
  roleCode: string;
  employeeId: string | null;
  actorName: string;
  isAdmin: boolean;
  isManager: boolean;
  isAccountant: boolean;
  isDesigner: boolean;
}

async function resolveActorRoleInfo(req: Request): Promise<ActorRoleInfo> {
  const actorName = req.actor?.actorName || 'Quản trị viên';
  if (!req.actor?.userId) {
    const fallbackAdmin = req.actor?.actorRole === 'Super Admin' || req.actor?.actorRole === 'Admin';
    const roleCode = fallbackAdmin ? 'super_admin' : 'designer';
    return {
      roleCode,
      employeeId: null,
      actorName,
      isAdmin: fallbackAdmin,
      isManager: fallbackAdmin,
      isAccountant: false,
      isDesigner: !fallbackAdmin,
    };
  }

  const user = await HrModel.getUserById(req.actor.userId);
  const emp = user?.employee_id ? await HrModel.getEmployeeById(user.employee_id) : null;
  const roles = await SystemModel.getRoles();
  const matchedRole = user?.role_id ? roles.find((r: any) => r.id === user.role_id) : null;
  const roleCode = String(matchedRole?.code || emp?.role_code || 'designer').toLowerCase();

  const isAdmin = roleCode === 'super_admin' || roleCode === 'admin';
  const isManager =
    isAdmin || roleCode === 'director' || roleCode === 'dept_manager' || roleCode === 'team_leader';
  const isAccountant = roleCode === 'accountant';
  const isDesigner = roleCode === 'designer';

  return {
    roleCode,
    employeeId: emp?.id || user?.employee_id || null,
    actorName: emp?.full_name || actorName,
    isAdmin,
    isManager,
    isAccountant,
    isDesigner,
  };
}

const VALID_JOB_STATUSES = [
  'Chờ tiếp nhận',
  'Đang thực hiện',
  'Chờ duyệt',
  'Yêu cầu chỉnh sửa',
  'Hoàn thành',
  'Đã đối soát tiền công',
];

export class PrintSupportController {
  // ======================== 1. QUẢN LÝ ĐỊNH MỨC TIỀN CÔNG (CHỈ ADMIN) ========================
  static async createRate(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isAdmin) {
        res.status(403).json({
          ok: false,
          error: 'Chỉ Super Admin / Admin mới có quyền cấu hình định mức tiền công Support.',
        });
        return;
      }

      const categoryName = String(req.body.category_name || '').trim();
      if (!categoryName) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập tên hạng mục thiết kế.' });
        return;
      }

      const existing = await PrintSupportModel.getRates();
      const rawCode =
        String(req.body.code || '')
          .trim()
          .toUpperCase() || generateSeqCode('SUP_DM', existing.length);

      const created = await PrintSupportModel.createRate({
        code: rawCode,
        category_name: categoryName,
        unit_label: String(req.body.unit_label || 'Mẫu').trim() || 'Mẫu',
        default_price: Math.max(0, Number(req.body.default_price) || 0),
        description: req.body.description ? String(req.body.description).trim() : null,
        is_active: req.body.is_active !== false,
        updated_by: info.actorName,
      });

      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Thêm định mức tiền công: ${categoryName}`,
        created.id,
        null,
        created
      );
      res.json({ ok: true, data: created });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi tạo định mức' });
    }
  }

  static async updateRate(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isAdmin) {
        res.status(403).json({
          ok: false,
          error: 'Chỉ Super Admin / Admin mới có quyền điều chỉnh định mức tiền công Support.',
        });
        return;
      }

      const id = String(req.params.id);
      const updates: Record<string, unknown> = { updated_by: info.actorName };
      if (req.body.category_name !== undefined) updates.category_name = String(req.body.category_name).trim();
      if (req.body.unit_label !== undefined) updates.unit_label = String(req.body.unit_label).trim();
      if (req.body.default_price !== undefined) {
        updates.default_price = Math.max(0, Number(req.body.default_price) || 0);
      }
      if (req.body.description !== undefined) updates.description = req.body.description;
      if (req.body.is_active !== undefined) updates.is_active = Boolean(req.body.is_active);

      const updated = await PrintSupportModel.updateRate(id, updates);
      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Cập nhật định mức: ${updated.category_name}`,
        id,
        null,
        updated
      );
      res.json({ ok: true, data: updated });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi cập nhật định mức' });
    }
  }

  static async deleteRate(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isAdmin) {
        res.status(403).json({ ok: false, error: 'Chỉ Admin mới có quyền xóa định mức.' });
        return;
      }
      const id = String(req.params.id);
      await PrintSupportModel.deleteRate(id);
      await SystemModel.writeAuditLog(req.actor, 'Support in ấn', 'Xóa định mức tiền công', id);
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi xóa định mức' });
    }
  }

  // ======================== 2. QUẢN LÝ CÔNG VIỆC SUPPORT ========================
  static async createJob(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isManager) {
        res.status(403).json({
          ok: false,
          error: 'Chỉ cấp Quản lý (Super Admin / Admin / Giám đốc / Trưởng phòng / Trưởng nhóm) mới có quyền tạo và phân công Job Support.',
        });
        return;
      }

      const payload = req.body;
      const existingJobs = await PrintSupportModel.getJobs();
      const jobCode = String(payload.job_code || '').trim() || generateSeqCode('SP', existingJobs.length);

      const quantity = Math.max(0.5, Number(payload.quantity) || 1);
      const unitPrice = Math.max(0, Number(payload.unit_price) || 0);
      const isManualFee = Boolean(payload.is_manual_fee);
      const feeAmount = isManualFee
        ? Math.max(0, Math.round(Number(payload.fee_amount) || 0))
        : Math.round(unitPrice * quantity);

      const status = VALID_JOB_STATUSES.includes(payload.status) ? payload.status : 'Chờ tiếp nhận';
      const nowIso = new Date().toISOString();

      const created = await PrintSupportModel.createJob({
        job_code: jobCode,
        received_date: payload.received_date || getTodayISO(),
        print_order_code: payload.print_order_code ? String(payload.print_order_code).trim() : null,
        customer_id: payload.customer_id || null,
        customer_name: String(payload.customer_name || 'Khách lẻ in ấn').trim() || 'Khách lẻ in ấn',
        rate_id: payload.rate_id || null,
        category_name: String(payload.category_name || 'Card visit').trim(),
        description: payload.description ? String(payload.description).trim() : null,
        designer_id: payload.designer_id || null,
        quantity,
        unit_price: unitPrice,
        fee_amount: feeAmount,
        is_manual_fee: isManualFee,
        deadline: payload.deadline || null,
        status: status === 'Đã đối soát tiền công' ? 'Hoàn thành' : status,
        revision_count: 0,
        started_at: ['Đang thực hiện', 'Chờ duyệt', 'Hoàn thành'].includes(status) ? nowIso : null,
        completed_at: status === 'Hoàn thành' ? nowIso : null,
        notes: payload.notes ? String(payload.notes).trim() : null,
        created_by: info.actorName,
        activity_log: [
          {
            at: nowIso,
            actor: info.actorName,
            action: 'Tạo công việc Support mới',
            detail: `${payload.category_name} • SL: ${quantity} • Công: ${feeAmount.toLocaleString('vi-VN')}đ`,
          },
        ],
      });

      if (created.designer_id) {
        await SystemModel.createNotification({
          title: `Giao Job Support in ấn: ${created.job_code}`,
          message: `${info.actorName} đã phân công job "${created.category_name}" (${created.customer_name}) cho bạn.`,
          category: 'project',
          recipient_employee_id: created.designer_id,
        });
      }

      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Tạo job Support mới: ${created.job_code}`,
        created.id,
        null,
        created
      );
      res.json({ ok: true, data: created });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi tạo công việc Support' });
    }
  }

  static async updateJob(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      const id = String(req.params.id);
      const oldJob = await PrintSupportModel.getJobById(id);
      if (!oldJob) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy công việc Support.' });
        return;
      }

      // Khóa chặt các job đã chốt đối soát tiền công để không bao giờ bị tính trùng / lệch tiền
      if (oldJob.status === 'Đã đối soát tiền công' || oldJob.settlement_id) {
        res.status(400).json({
          ok: false,
          error: 'Công việc này đã được chốt đối soát tiền công nên không thể chỉnh sửa tiền công hoặc trạng thái.',
        });
        return;
      }

      const payload = req.body;
      const nowIso = new Date().toISOString();
      const prevLogs = Array.isArray(oldJob.activity_log) ? oldJob.activity_log : [];

      // Nếu là Designer: chỉ được cập nhật tiến độ / trạng thái / ghi chú cho job giao cho chính mình
      if (!info.isManager) {
        if (!info.employeeId || oldJob.designer_id !== info.employeeId) {
          res.status(403).json({
            ok: false,
            error: 'Bạn chỉ có thể cập nhật tiến độ công việc Support được phân công cho chính mình.',
          });
          return;
        }

        const nextStatus =
          payload.status && VALID_JOB_STATUSES.includes(payload.status) && payload.status !== 'Đã đối soát tiền công'
            ? payload.status
            : oldJob.status;

        let startedAt = oldJob.started_at;
        let completedAt = oldJob.completed_at;
        let revisionCount = Number(oldJob.revision_count) || 0;

        if (nextStatus === 'Đang thực hiện' && !startedAt) {
          startedAt = nowIso;
        }
        if (nextStatus === 'Yêu cầu chỉnh sửa' && oldJob.status !== 'Yêu cầu chỉnh sửa') {
          revisionCount += 1;
          completedAt = null;
        }
        if (nextStatus === 'Hoàn thành') {
          if (!startedAt) startedAt = oldJob.created_at || nowIso;
          if (!completedAt) completedAt = nowIso;
        } else if (nextStatus !== 'Hoàn thành') {
          completedAt = null;
        }

        const logItems = [...prevLogs];
        if (nextStatus !== oldJob.status) {
          logItems.push({
            at: nowIso,
            actor: info.actorName,
            action: `Cập nhật trạng thái: ${oldJob.status} → ${nextStatus}`,
            detail: payload.notes !== undefined ? String(payload.notes) : undefined,
          });
        }

        const updated = await PrintSupportModel.updateJob(id, {
          status: nextStatus,
          notes: payload.notes !== undefined ? payload.notes : oldJob.notes,
          started_at: startedAt,
          completed_at: completedAt,
          revision_count: revisionCount,
          activity_log: logItems,
        });

        await SystemModel.writeAuditLog(
          req.actor,
          'Support in ấn',
          `Designer cập nhật job ${oldJob.job_code}: ${nextStatus}`,
          id,
          oldJob,
          updated
        );
        res.json({ ok: true, data: updated });
        return;
      }

      // Cấp Quản lý / Admin: Được phép sửa đầy đủ thông tin, phân công Designer và sửa tay tiền công đặc biệt
      const nextStatus =
        payload.status && VALID_JOB_STATUSES.includes(payload.status) && payload.status !== 'Đã đối soát tiền công'
          ? payload.status
          : oldJob.status;

      const quantity =
        payload.quantity !== undefined ? Math.max(0.5, Number(payload.quantity) || 1) : Number(oldJob.quantity) || 1;
      const unitPrice =
        payload.unit_price !== undefined
          ? Math.max(0, Number(payload.unit_price) || 0)
          : Number(oldJob.unit_price) || 0;
      const isManualFee =
        payload.is_manual_fee !== undefined ? Boolean(payload.is_manual_fee) : Boolean(oldJob.is_manual_fee);
      const feeAmount = isManualFee
        ? Math.max(0, Math.round(Number(payload.fee_amount ?? oldJob.fee_amount) || 0))
        : Math.round(unitPrice * quantity);

      let startedAt = oldJob.started_at;
      let completedAt = oldJob.completed_at;
      let revisionCount = Number(oldJob.revision_count) || 0;

      if (nextStatus === 'Đang thực hiện' && !startedAt) {
        startedAt = nowIso;
      }
      if (nextStatus === 'Yêu cầu chỉnh sửa' && oldJob.status !== 'Yêu cầu chỉnh sửa') {
        revisionCount += 1;
        completedAt = null;
      }
      if (nextStatus === 'Hoàn thành') {
        if (!startedAt) startedAt = oldJob.created_at || nowIso;
        if (!completedAt) completedAt = nowIso;
      } else if (nextStatus !== 'Hoàn thành') {
        completedAt = null;
      }

      const logDetails: string[] = [];
      if (nextStatus !== oldJob.status) {
        logDetails.push(`Trạng thái: ${oldJob.status} → ${nextStatus}`);
      }
      if (feeAmount !== Number(oldJob.fee_amount)) {
        logDetails.push(
          `Tiền công: ${Number(oldJob.fee_amount).toLocaleString('vi-VN')}đ → ${feeAmount.toLocaleString('vi-VN')}đ`
        );
      }
      if (payload.designer_id !== undefined && payload.designer_id !== oldJob.designer_id) {
        logDetails.push('Thay đổi Designer phụ trách');
      }

      const logItems =
        logDetails.length > 0
          ? [
              ...prevLogs,
              {
                at: nowIso,
                actor: info.actorName,
                action: 'Chỉnh sửa công việc Support',
                detail: logDetails.join(' • '),
              },
            ]
          : prevLogs;

      const updated = await PrintSupportModel.updateJob(id, {
        received_date: payload.received_date ?? oldJob.received_date,
        print_order_code:
          payload.print_order_code !== undefined ? payload.print_order_code : oldJob.print_order_code,
        customer_id: payload.customer_id !== undefined ? payload.customer_id || null : oldJob.customer_id,
        customer_name:
          payload.customer_name !== undefined ? String(payload.customer_name).trim() : oldJob.customer_name,
        rate_id: payload.rate_id !== undefined ? payload.rate_id || null : oldJob.rate_id,
        category_name:
          payload.category_name !== undefined ? String(payload.category_name).trim() : oldJob.category_name,
        description: payload.description !== undefined ? payload.description : oldJob.description,
        designer_id: payload.designer_id !== undefined ? payload.designer_id || null : oldJob.designer_id,
        quantity,
        unit_price: unitPrice,
        fee_amount: feeAmount,
        is_manual_fee: isManualFee,
        deadline: payload.deadline !== undefined ? payload.deadline || null : oldJob.deadline,
        status: nextStatus,
        revision_count: revisionCount,
        started_at: startedAt,
        completed_at: completedAt,
        notes: payload.notes !== undefined ? payload.notes : oldJob.notes,
        activity_log: logItems,
      });

      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Cập nhật job Support ${oldJob.job_code}`,
        id,
        oldJob,
        updated
      );
      res.json({ ok: true, data: updated });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi cập nhật công việc' });
    }
  }

  static async deleteJob(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isManager) {
        res.status(403).json({ ok: false, error: 'Chỉ cấp Quản lý / Admin mới có quyền xóa Job Support.' });
        return;
      }

      const id = String(req.params.id);
      const oldJob = await PrintSupportModel.getJobById(id);
      if (!oldJob) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy công việc.' });
        return;
      }
      if (oldJob.status === 'Đã đối soát tiền công' || oldJob.settlement_id) {
        res.status(400).json({
          ok: false,
          error: 'Không thể xóa công việc đã đối soát tiền công để bảo toàn lịch sử chi phí.',
        });
        return;
      }

      await PrintSupportModel.deleteJob(id);
      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Xóa job Support ${oldJob.job_code}`,
        id,
        oldJob,
        null
      );
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi xóa công việc' });
    }
  }

  // ======================== 3. ĐỐI SOÁT & THANH TOÁN TIỀN CÔNG ========================
  static async createSettlement(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isManager && !info.isAccountant) {
        res.status(403).json({
          ok: false,
          error: 'Chỉ Quản lý, Kế toán hoặc Admin mới có quyền lập bảng đối soát tiền công Support.',
        });
        return;
      }

      const designerId = String(req.body.designer_id || '').trim();
      const periodMonth = Number(req.body.period_month);
      const periodYear = Number(req.body.period_year);
      const notes = req.body.notes ? String(req.body.notes).trim() : null;

      if (!designerId || !periodMonth || !periodYear) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng chọn Designer và kỳ tháng/năm đối soát.',
        });
        return;
      }

      const [designer, allJobs, allSettlements, allExpenses] = await Promise.all([
        HrModel.getEmployeeById(designerId),
        PrintSupportModel.getJobs(),
        PrintSupportModel.getSettlements(),
        FinanceModel.getExpenses(),
      ]);

      if (!designer) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy hồ sơ Designer.' });
        return;
      }

      const prefix = `${periodYear}-${String(periodMonth).padStart(2, '0')}`;
      // Lọc đúng các job của Designer đã Hoàn thành, CHƯA gắn settlement_id (chống đối soát trùng 100%)
      const eligibleJobs = allJobs.filter((j: any) => {
        if (j.designer_id !== designerId) return false;
        if (j.status !== 'Hoàn thành' || j.settlement_id) return false;
        const effectiveDate = String(j.completed_at || j.received_date || j.created_at || '').slice(0, 7);
        return effectiveDate === prefix;
      });

      if (eligibleJobs.length === 0) {
        res.status(400).json({
          ok: false,
          error: `Không có job "Hoàn thành" nào chưa đối soát của ${designer.full_name} trong Tháng ${periodMonth}/${periodYear}.`,
        });
        return;
      }

      const totalJobs = eligibleJobs.length;
      const totalQuantity = eligibleJobs.reduce((s: number, j: any) => s + (Number(j.quantity) || 0), 0);
      const totalFeeAmount = eligibleJobs.reduce((s: number, j: any) => s + (Number(j.fee_amount) || 0), 0);

      const settlementCode = generateSeqCode('DS-SUP', allSettlements.length);

      // Tự động tạo 1 khoản chi phí nhân sự trực tiếp duy nhất tại Phân hệ 9 (Quản lý chi phí)
      let syncedExpenseId: string | null = null;
      if (totalFeeAmount > 0) {
        const expCode = generateSeqCode('CP-SUP', allExpenses.length);
        const createdExp = await FinanceModel.createExpense({
          expense_code: expCode,
          expense_scope: 'hr',
          project_id: null,
          title: `Tiền công Support in ấn T${periodMonth}/${periodYear} - ${designer.full_name} (${totalJobs} job)`,
          category_name: 'Tiền công Support in ấn',
          amount_before_tax: totalFeeAmount,
          vat_rate: 0,
          vat_amount: 0,
          amount_after_tax: totalFeeAmount,
          is_vat_deductible: true,
          expense_date: getTodayISO(),
          proposer_id: info.employeeId,
          proposer_name: info.actorName,
          approver_name: info.actorName,
          recipient_name: designer.full_name,
          status: 'Chờ thanh toán',
          notes: `Đồng bộ tự động từ phiếu đối soát Support ${settlementCode} (${totalJobs} công việc, tổng SL: ${totalQuantity}).`,
        });
        syncedExpenseId = createdExp?.id || null;
      }

      const createdSettlement = await PrintSupportModel.createSettlement({
        settlement_code: settlementCode,
        designer_id: designerId,
        period_month: periodMonth,
        period_year: periodYear,
        total_jobs: totalJobs,
        total_quantity: totalQuantity,
        total_fee_amount: totalFeeAmount,
        paid_amount: 0,
        remaining_amount: totalFeeAmount,
        payment_status: totalFeeAmount === 0 ? 'Đã thanh toán' : 'Chưa thanh toán',
        synced_expense_id: syncedExpenseId,
        payment_history: [],
        notes,
        created_by: info.actorName,
      });

      // Khóa trạng thái toàn bộ các job trong đợt này thành 'Đã đối soát tiền công'
      await PrintSupportModel.updateJobsByIds(
        eligibleJobs.map((j: any) => j.id),
        {
          status: 'Đã đối soát tiền công',
          settlement_id: createdSettlement.id,
        }
      );

      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Lập đối soát tiền công ${settlementCode} cho ${designer.full_name}`,
        createdSettlement.id,
        null,
        createdSettlement
      );

      res.json({ ok: true, data: createdSettlement });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Lỗi lập đối soát tiền công' });
    }
  }

  static async recordSettlementPayment(req: Request, res: Response) {
    try {
      const info = await resolveActorRoleInfo(req);
      if (!info.isAdmin && !info.isAccountant && info.roleCode !== 'director') {
        res.status(403).json({
          ok: false,
          error: 'Chỉ Kế toán, Giám đốc hoặc Admin mới có quyền xác nhận thanh toán tiền công Support.',
        });
        return;
      }

      const id = String(req.params.id);
      const settlement = await PrintSupportModel.getSettlementById(id);
      if (!settlement) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy phiếu đối soát.' });
        return;
      }

      const payAmount = Math.round(Number(req.body.amount) || 0);
      const method = String(req.body.method || 'Chuyển khoản').trim();
      const note = req.body.note ? String(req.body.note).trim() : '';

      const currentRemaining = Number(settlement.remaining_amount) || 0;
      if (payAmount <= 0 || payAmount > currentRemaining) {
        res.status(400).json({
          ok: false,
          error: `Số tiền thanh toán phải lớn hơn 0 và không vượt quá số còn lại (${currentRemaining.toLocaleString('vi-VN')}đ).`,
        });
        return;
      }

      const newPaid = (Number(settlement.paid_amount) || 0) + payAmount;
      const newRemaining = Math.max(0, (Number(settlement.total_fee_amount) || 0) - newPaid);
      const nextStatus = newRemaining === 0 ? 'Đã thanh toán' : 'Thanh toán một phần';
      const nowIso = new Date().toISOString();

      const history = Array.isArray(settlement.payment_history) ? [...settlement.payment_history] : [];
      history.push({
        paid_at: nowIso,
        amount: payAmount,
        method,
        confirmed_by: info.actorName,
        note,
      });

      const updated = await PrintSupportModel.updateSettlement(id, {
        paid_amount: newPaid,
        remaining_amount: newRemaining,
        payment_status: nextStatus,
        payment_history: history,
        confirmed_by: info.actorName,
        confirmed_at: nowIso,
      });

      // Đồng bộ trạng thái phiếu chi sang 'Đã thanh toán' khi trả đủ
      if (settlement.synced_expense_id && newRemaining === 0) {
        try {
          await FinanceModel.updateExpense(settlement.synced_expense_id, {
            status: 'Đã thanh toán',
            approver_name: info.actorName,
          });
        } catch {
          // Bỏ qua nếu phiếu chi đã bị xóa thủ công
        }
      }

      await SystemModel.writeAuditLog(
        req.actor,
        'Support in ấn',
        `Xác nhận thanh toán ${payAmount.toLocaleString('vi-VN')}đ cho đối soát ${settlement.settlement_code}`,
        id,
        settlement,
        updated
      );

      res.json({ ok: true, data: updated });
    } catch (err: unknown) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Lỗi xác nhận thanh toán đối soát',
      });
    }
  }
}
