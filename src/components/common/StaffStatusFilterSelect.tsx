import React from 'react';
import { UserCheck } from 'lucide-react';
import type { StaffWorkStatusFilter } from '../../utils/staffStatusFilter';

interface StaffStatusFilterSelectProps {
  value: StaffWorkStatusFilter;
  onChange: (val: StaffWorkStatusFilter) => void;
  className?: string;
  compact?: boolean;
  dark?: boolean;
}

export const StaffStatusFilterSelect: React.FC<StaffStatusFilterSelectProps> = ({
  value,
  onChange,
  className = '',
  compact = false,
  dark = false
}) => {
  const baseClasses = dark
    ? 'bg-slate-800 border-slate-700 text-slate-200 focus:ring-orange-500'
    : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 focus:ring-orange-500';

  const activeHighlight =
    value === 'active'
      ? 'border-emerald-500/70 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40'
      : value === 'resigned'
      ? 'border-rose-500/70 text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/40'
      : baseClasses;

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <UserCheck
        className={`w-3.5 h-3.5 shrink-0 ${
          value === 'active'
            ? 'text-emerald-500'
            : value === 'resigned'
            ? 'text-rose-500'
            : 'text-slate-400'
        }`}
      />
      <select
        value={value}
        onChange={e => onChange(e.target.value as StaffWorkStatusFilter)}
        aria-label="Lọc trạng thái nhân viên làm việc hoặc nghỉ việc"
        className={`border rounded-lg font-semibold focus:outline-none focus:ring-1 cursor-pointer transition-colors ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } ${activeHighlight}`}
      >
        <option value="all">Tất cả NV (Làm &amp; Nghỉ)</option>
        <option value="active">NV Đang làm việc</option>
        <option value="resigned">NV Đã nghỉ việc</option>
      </select>
    </div>
  );
};
