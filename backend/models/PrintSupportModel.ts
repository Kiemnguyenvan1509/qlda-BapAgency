import { requireSupabaseDb } from '../config/supabase';

function isMissingTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function throwFriendlyDbError(err: any): never {
  if (isMissingTableError(err)) {
    throw new Error(
      'Chưa khởi tạo bảng Phân hệ 13 trên Supabase. Vui lòng chạy file supabase/migration_13_print_support.sql trong mục SQL Editor của Supabase.'
    );
  }
  throw new Error(err?.message || 'Lỗi truy vấn dữ liệu Support in ấn');
}

export class PrintSupportModel {
  // ======================== RATES (ĐỊNH MỨC TIỀN CÔNG) ========================
  static async getRates() {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_rates')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      if (isMissingTableError(error)) return [];
      throw error;
    }
    return data || [];
  }

  static async getRatesWithStatus(): Promise<{ ready: boolean; rows: any[] }> {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_rates')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      if (isMissingTableError(error)) return { ready: false, rows: [] };
      throw error;
    }
    return { ready: true, rows: data || [] };
  }

  static async createRate(payload: Record<string, unknown>) {
    const db = requireSupabaseDb();
    const { data, error } = await db.from('print_support_rates').insert(payload).select('*').single();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async updateRate(id: string, payload: Record<string, unknown>) {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_rates')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async deleteRate(id: string) {
    const db = requireSupabaseDb();
    const { error } = await db.from('print_support_rates').delete().eq('id', id);
    if (error) throwFriendlyDbError(error);
  }

  // ======================== JOBS (CÔNG VIỆC SUPPORT) ========================
  static async getJobs() {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_jobs')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingTableError(error)) return [];
      throw error;
    }
    return data || [];
  }

  static async getJobById(id: string) {
    const db = requireSupabaseDb();
    const { data, error } = await db.from('print_support_jobs').select('*').eq('id', id).maybeSingle();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async createJob(payload: Record<string, unknown>) {
    const db = requireSupabaseDb();
    const { data, error } = await db.from('print_support_jobs').insert(payload).select('*').single();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async updateJob(id: string, payload: Record<string, unknown>) {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_jobs')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async updateJobsByIds(ids: string[], payload: Record<string, unknown>) {
    if (ids.length === 0) return;
    const db = requireSupabaseDb();
    const { error } = await db
      .from('print_support_jobs')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .in('id', ids);
    if (error) throwFriendlyDbError(error);
  }

  static async deleteJob(id: string) {
    const db = requireSupabaseDb();
    const { error } = await db.from('print_support_jobs').delete().eq('id', id);
    if (error) throwFriendlyDbError(error);
  }

  // ======================== SETTLEMENTS (ĐỐI SOÁT & THANH TOÁN) ========================
  static async getSettlements() {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_settlements')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingTableError(error)) return [];
      throw error;
    }
    return data || [];
  }

  static async getSettlementById(id: string) {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_settlements')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async createSettlement(payload: Record<string, unknown>) {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_settlements')
      .insert(payload)
      .select('*')
      .single();
    if (error) throwFriendlyDbError(error);
    return data;
  }

  static async updateSettlement(id: string, payload: Record<string, unknown>) {
    const db = requireSupabaseDb();
    const { data, error } = await db
      .from('print_support_settlements')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throwFriendlyDbError(error);
    return data;
  }
}
