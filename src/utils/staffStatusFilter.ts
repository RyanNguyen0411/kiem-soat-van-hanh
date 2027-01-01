import type { DatasetState } from '../types/dashboard';
import { stripVietnameseDiacritics } from './normalizationEngine';

export type StaffWorkStatusFilter = 'all' | 'active' | 'resigned';

export interface StaffStatusSets {
  activeIds: Set<string>;
  resignedIds: Set<string>;
  activeNames: Set<string>;
  resignedNames: Set<string>;
}

/**
 * Xây dựng tập hợp ID và Tên chuẩn hóa cho Nhân viên đang làm việc và Nhân viên đã nghỉ việc
 * từ 2 nguồn chính thức: `dataset.nhanSu` và `dataset.nghiViec`.
 */
export function buildStaffStatusSets(dataset: Pick<DatasetState, 'nhanSu' | 'nghiViec'>): StaffStatusSets {
  const activeIds = new Set<string>();
  const resignedIds = new Set<string>();
  const activeNames = new Set<string>();
  const resignedNames = new Set<string>();

  (dataset.nghiViec || []).forEach(r => {
    const id = String(r.id || '').trim();
    const name = stripVietnameseDiacritics(r.ten || '');
    if (id) resignedIds.add(id);
    if (name) resignedNames.add(name);
  });

  (dataset.nhanSu || []).forEach(r => {
    const id = String(r.maNV || '').trim();
    const name = stripVietnameseDiacritics(r.tenNV || '');
    const statusNorm = stripVietnameseDiacritics(r.trangThai || '');
    const isResigned = statusNorm.includes('nghi') || (id ? resignedIds.has(id) : false);

    if (isResigned) {
      if (id) resignedIds.add(id);
      if (name) resignedNames.add(name);
    } else {
      if (id) activeIds.add(id);
      if (name) activeNames.add(name);
    }
  });

  return { activeIds, resignedIds, activeNames, resignedNames };
}

/**
 * Kiểm tra một nhân viên có khớp với bộ lọc Trạng thái làm việc (Tất cả / Đang làm việc / Đã nghỉ việc) hay không.
 */
export function matchesStaffWorkStatus(
  maNV: string | undefined | null,
  tenNV: string | undefined | null,
  filter: StaffWorkStatusFilter,
  sets: StaffStatusSets
): boolean {
  if (filter === 'all') return true;

  const id = String(maNV || '').trim();
  const name = stripVietnameseDiacritics(tenNV || '');

  const isResigned =
    (id ? sets.resignedIds.has(id) : false) ||
    (!id && name ? sets.resignedNames.has(name) : false) ||
    (name ? sets.resignedNames.has(name) && !sets.activeIds.has(id) : false);

  if (filter === 'resigned') {
    return isResigned;
  }

  // filter === 'active'
  return !isResigned;
}
