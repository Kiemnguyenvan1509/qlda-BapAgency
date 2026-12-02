-- =================================================================================
-- PHÂN HỆ 13: QUẢN LÝ SUPPORT IN ẤN (MIGRATION SQL BỔ SUNG AN TOÀN)
-- Hướng dẫn: Copy toàn bộ nội dung file này vào mục SQL Editor trên Supabase
-- và nhấn "Run" (Không ảnh hưởng bất kỳ bảng hay dữ liệu nào của 12 phân hệ cũ).
-- =================================================================================

-- 1. BẢNG ĐỊNH MỨC TIỀN CÔNG SUPPORT IN ẤN (Mục 3.3)
CREATE TABLE IF NOT EXISTS public.print_support_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  category_name TEXT NOT NULL,
  unit_label TEXT NOT NULL DEFAULT 'Mẫu',
  default_price NUMERIC(18,2) NOT NULL DEFAULT 0,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. BẢNG ĐỐI SOÁT & THANH TOÁN TIỀN CÔNG SUPPORT (Mục 3.5)
CREATE TABLE IF NOT EXISTS public.print_support_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_code TEXT UNIQUE NOT NULL,
  designer_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  period_month INTEGER NOT NULL CHECK (period_month >= 1 AND period_month <= 12),
  period_year INTEGER NOT NULL,
  total_jobs INTEGER NOT NULL DEFAULT 0,
  total_quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_fee_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  remaining_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Chưa thanh toán' CHECK (payment_status IN ('Chưa thanh toán', 'Thanh toán một phần', 'Đã thanh toán')),
  synced_expense_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
  payment_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  confirmed_by TEXT,
  confirmed_at TIMESTAMPTZ,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. BẢNG DANH SÁCH CÔNG VIỆC SUPPORT IN ẤN (Mục 3.2 & 3.4)
CREATE TABLE IF NOT EXISTS public.print_support_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_code TEXT UNIQUE NOT NULL,
  received_date DATE NOT NULL DEFAULT CURRENT_DATE,
  print_order_code TEXT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  rate_id UUID REFERENCES public.print_support_rates(id) ON DELETE SET NULL,
  category_name TEXT NOT NULL,
  description TEXT,
  designer_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  quantity NUMERIC(12,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(18,2) NOT NULL DEFAULT 0,
  fee_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  is_manual_fee BOOLEAN NOT NULL DEFAULT false,
  deadline DATE,
  status TEXT NOT NULL DEFAULT 'Chờ tiếp nhận' CHECK (status IN (
    'Chờ tiếp nhận',
    'Đang thực hiện',
    'Chờ duyệt',
    'Yêu cầu chỉnh sửa',
    'Hoàn thành',
    'Đã đối soát tiền công'
  )),
  revision_count INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  settlement_id UUID REFERENCES public.print_support_settlements(id) ON DELETE SET NULL,
  notes TEXT,
  activity_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. MỞ RỘNG BẢNG CHI TIẾT LƯƠNG ĐỂ HIỂN THỊ RIÊNG TIỀN CÔNG SUPPORT (THAM KHẢO / TRẢ RIÊNG)
ALTER TABLE public.payroll_details
  ADD COLUMN IF NOT EXISTS support_fee NUMERIC(18,2) NOT NULL DEFAULT 0;

-- 5. BẬT RLS VÀ POLICY CHO 3 BẢNG MỚI
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['print_support_rates', 'print_support_settlements', 'print_support_jobs']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS "allow_all_authenticated_and_anon_%I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "allow_all_authenticated_and_anon_%I" ON public.%I FOR ALL USING (true) WITH CHECK (true);', t, t);
  END LOOP;
END;
$$;

-- 6. KHỞI TẠO ĐỊNH MỨC TIỀN CÔNG SUPPORT MẪU & DANH MỤC CHI PHÍ NHÂN SỰ SUPPORT
INSERT INTO public.print_support_rates (code, category_name, unit_label, default_price, description) VALUES
  ('SUP_CARD', 'Card visit', 'Mẫu', 50000, 'Hỗ trợ thiết kế / bình file Card visit in ấn'),
  ('SUP_DECAL', 'Decal', 'Mẫu', 50000, 'Thiết kế & xuất file in Decal'),
  ('SUP_TEM', 'Tem nhãn', 'Mẫu', 50000, 'Thiết kế tem nhãn sản phẩm in ấn'),
  ('SUP_TOROI', 'Tờ rơi', 'Mặt', 100000, 'Thiết kế tờ rơi phục vụ in ấn'),
  ('SUP_MENU', 'Menu', 'Trang', 80000, 'Thiết kế & dàn trang Menu nhà hàng / quán'),
  ('SUP_CATALOGUE', 'Catalogue', 'Trang', 100000, 'Hỗ trợ chỉnh sửa / dàn trang Catalogue in ấn'),
  ('SUP_STANDEE', 'Standee / Banner in', 'Mẫu', 80000, 'Thiết kế Standee, Poster, Banner in bạt/PP'),
  ('SUP_KHAC', 'Ấn phẩm in ấn khác', 'Mẫu', 50000, 'Các hạng mục hỗ trợ thiết kế in ấn khác')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.expense_categories (code, name, expense_scope) VALUES
  ('CP_NS_SUP', 'Tiền công Support in ấn', 'hr')
ON CONFLICT (code) DO NOTHING;
