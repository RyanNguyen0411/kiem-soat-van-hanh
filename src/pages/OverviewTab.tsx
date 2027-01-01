import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  LayoutDashboard,
  TrendingUp, 
  Package, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Coins, 
  Users, 
  Building2, 
  ArrowUpRight, 
  ArrowDownRight,
  ShieldAlert,
  Flame,
  ChevronRight,
  ChevronDown,
  Calendar,
  CalendarDays,
  CalendarRange,
  RotateCcw,
  Filter,
  X,
  Check,
  FileSpreadsheet,
  Target,
  Compass,
  HeartPulse,
  Info,
  PackageX,
  Database,
  Eye,
  Truck,
  ArrowLeftRight,
  Layers,
  Activity,
  CornerDownLeft
} from 'lucide-react';
import { UnifiedDrillDownModal } from '../components/common/UnifiedDrillDownModal';
import type { DrillDownColumn, DrillDownSummaryKpi } from '../components/common/UnifiedDrillDownModal';
import { ChartEmptyState } from '../components/common/ChartEmptyState';
import { StaffStatusFilterSelect } from '../components/common/StaffStatusFilterSelect';
import { buildStaffStatusSets, matchesStaffWorkStatus, type StaffWorkStatusFilter } from '../utils/staffStatusFilter';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine
} from 'recharts';
import { useDashboard } from '../context/DashboardContext';
import { 
  calculateOverviewKPIs, 
  calculatePostOfficeSummaries, 
  calculateEmployeeSummaries, 
  calculateDailyTrends,
  calculateExecutiveOverviewScope,
  normalizeOrderId,
  dedupeGltRecords,
  dedupeLcRecords
} from '../services/kpiEngine';
import { PeriodicComparisonSection } from '../components/common/PeriodicComparisonSection';
import { 
  sortDatesDesc, 
  extractMonths, 
  extractWeeks,
  getCurrentMonthKey
} from '../utils/dateEngine';
import { 
  safeToFixed, 
  safeFormatPercent, 
  safeFormatNumber 
} from '../utils';

export const OverviewTab: React.FC = () => {
  const { 
    dataset, 
    syncStatus,
    setActiveTab, 
    navigateToTab, 
    selectedBuuCucGlobal, 
    setSelectedBuuCucGlobal,
    selectedDateGlobal,
    setSelectedDateGlobal 
  } = useDashboard();
  const [selectedBuuCuc, setSelectedBuuCuc] = useState<string | null>(null);

  // Chế độ xem nghiệp vụ: TỔNG QUAN (ALL) | LẤY HÀNG (PICKUP) | GIAO HÀNG (DELIVERY) | TRẢ HÀNG (RETURN)
  const [operationView, setOperationView] = useState<'ALL' | 'PICKUP' | 'DELIVERY' | 'RETURN'>('ALL');


  // =========================================================================
  // UNIFIED GLOBAL FILTER STATE CHO TOÀN BỘ DATA TRONG TASK TỔNG QUAN
  // =========================================================================
  const lastPushedBcRef = useRef<string>(selectedBuuCucGlobal || 'all');
  const lastPushedDateRef = useRef<string>(selectedDateGlobal || 'all');

  const [filterBuuCuc, setFilterBuuCuc] = useState<string>(() => selectedBuuCucGlobal || 'all');

  // Tự động đồng bộ khi chuyển tab với bưu cục được chọn từ các task khác (chỉ cập nhật khi thay đổi từ bên ngoài)
  useEffect(() => {
    if (selectedBuuCucGlobal !== lastPushedBcRef.current) {
      lastPushedBcRef.current = selectedBuuCucGlobal || 'all';
      setFilterBuuCuc(selectedBuuCucGlobal || 'all');
    }
  }, [selectedBuuCucGlobal]);
  // Mặc định luôn là 'current' (tháng hiện tại); chỉ mở rộng khi người dùng chủ động chọn
  const [filterMonth, setFilterMonth] = useState<string>('current');
  const [filterWeek, setFilterWeek] = useState<string>('all');
  const [filterDates, setFilterDates] = useState<string[]>(() =>
    selectedDateGlobal && selectedDateGlobal !== 'all' ? [selectedDateGlobal] : []
  );
  const [filterLoaiHang, setFilterLoaiHang] = useState<string>('all');
  const [staffStatusFilter, setStaffStatusFilter] = useState<StaffWorkStatusFilter>('all');

  const staffStatusSets = useMemo(
    () => buildStaffStatusSets(dataset),
    [dataset.nhanSu, dataset.nghiViec]
  );

  // Tự động đồng bộ Ngày từ Global Filter (chỉ cập nhật khi thay đổi từ bên ngoài)
  useEffect(() => {
    if (selectedDateGlobal !== lastPushedDateRef.current) {
      lastPushedDateRef.current = selectedDateGlobal || 'all';
      if (selectedDateGlobal && selectedDateGlobal !== 'all') {
        setFilterDates([selectedDateGlobal]);
        setFilterMonth('all');
        setFilterWeek('all');
      } else {
        setFilterDates([]);
      }
    }
  }, [selectedDateGlobal]);

  // Quản lý trạng thái mở dạng cuộn cho 3 bộ lọc: Tháng, Tuần, Ngày
  const [openDropdown, setOpenDropdown] = useState<'month' | 'week' | 'date' | null>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);

  // Tự động thu gọn bộ lọc khi nhấn bất kỳ nơi nào trên màn hình
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filterBarRef.current && !filterBarRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    if (openDropdown !== null) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [openDropdown]);

  // Extract all available dates sorted from newest to oldest (Gần nhất -> Xa nhất)
  const allUniqueDatesDesc = useMemo(() => {
    const rawDates = dataset.gtcBuuCuc.map(r => r.ngay).filter(Boolean);
    const unique = [...new Set(rawDates)];
    return sortDatesDesc(unique); // Newest to oldest
  }, [dataset.gtcBuuCuc]);

  // Extract available months and weeks
  const availableMonths = useMemo(() => {
    return extractMonths(allUniqueDatesDesc);
  }, [allUniqueDatesDesc]);

  // Tháng hiện tại (ưu tiên tháng theo ngày hôm nay hoặc tháng mới nhất có dữ liệu)
  const currentMonthKey = useMemo(() => {
    return getCurrentMonthKey(availableMonths);
  }, [availableMonths]);

  // Key tháng đang có hiệu lực (nếu là 'current' thì trả về currentMonthKey)
  const activeMonthKey = useMemo(() => {
    if (filterMonth === 'current') return currentMonthKey;
    return filterMonth;
  }, [filterMonth, currentMonthKey]);

  const availableWeeks = useMemo(() => {
    return extractWeeks(allUniqueDatesDesc);
  }, [allUniqueDatesDesc]);

  // Handle Month Selection (Dạng cuộn)
  const handleSelectMonth = (monthKey: string) => {
    setFilterMonth(monthKey);
    setFilterWeek('all'); // reset week
    setFilterDates([]); // clear custom date ticks
    lastPushedDateRef.current = 'all';
    setSelectedDateGlobal('all');
    setOpenDropdown(null);
  };

  // Handle Week Selection (Dạng cuộn)
  const handleSelectWeek = (weekKey: string) => {
    setFilterWeek(weekKey);
    setFilterMonth('all'); // reset month
    setFilterDates([]); // clear custom date ticks
    lastPushedDateRef.current = 'all';
    setSelectedDateGlobal('all');
    setOpenDropdown(null);
  };

  // Toggle single date tick - Fix triệt để lỗi không tick được ngày, cho phép chọn ngày mong muốn
  const handleToggleDate = (dateStr: string) => {
    setFilterMonth('all');
    setFilterWeek('all');
    setFilterDates(prev => {
      let next: string[];
      if (prev.length === 0) {
        // Đang xem tất cả các ngày, khi tick vào 1 ngày thì chỉ lọc riêng ngày đó
        next = [dateStr];
      } else if (prev.includes(dateStr)) {
        next = prev.filter(d => d !== dateStr);
      } else {
        next = sortDatesDesc([...prev, dateStr]);
      }
      const targetDate = next.length === 1 ? next[0] : 'all';
      lastPushedDateRef.current = targetDate;
      setSelectedDateGlobal(targetDate);
      return next;
    });
  };

  // Reset all filters to default (luôn đưa về tháng hiện tại)
  const handleResetAllFilters = () => {
    setFilterBuuCuc('all');
    setFilterMonth('current');
    setFilterWeek('all');
    setFilterDates([]);
    setFilterLoaiHang('all');
    lastPushedBcRef.current = 'all';
    lastPushedDateRef.current = 'all';
    setSelectedBuuCucGlobal('all');
    setSelectedDateGlobal('all');
    setOpenDropdown(null);
  };

  // Check if any filter is actively applied
  const isFilterActive = useMemo(() => {
    return (
      filterBuuCuc !== 'all' ||
      (filterMonth !== 'current' && filterMonth !== currentMonthKey) ||
      filterWeek !== 'all' ||
      filterDates.length > 0 ||
      filterLoaiHang !== 'all'
    );
  }, [filterBuuCuc, filterMonth, currentMonthKey, filterWeek, filterDates, filterLoaiHang]);

  // Calculate Effective Dates based on priority: Custom ticked dates > Week dates > Month dates > All
  const effectiveDates = useMemo(() => {
    if (filterDates.length > 0) return filterDates;
    if (filterWeek !== 'all') {
      const w = availableWeeks.find(x => x.key === filterWeek);
      if (w) return w.dates;
    }
    if (activeMonthKey !== 'all') {
      const m = availableMonths.find(x => x.key === activeMonthKey);
      if (m) return m.dates;
    }
    return []; // Empty means all available dates
  }, [filterDates, filterWeek, activeMonthKey, availableWeeks, availableMonths]);

  // Filter options for dropdowns
  const buuCucOptions = useMemo(() => {
    const list = [...new Set(dataset.gtcBuuCuc.map(r => r.buuCuc))].filter(Boolean);
    return list;
  }, [dataset.gtcBuuCuc]);

  const loaiHangOptions = useMemo(() => {
    const list = [...new Set(dataset.gtcBuuCuc.map(r => r.loaiHang))].filter(Boolean);
    return list;
  }, [dataset.gtcBuuCuc]);

  // Apply filters uniformly to all datasets in Overview Tab
  const filteredGtcBc = useMemo(() => {
    return dataset.gtcBuuCuc.filter(r => {
      if (filterBuuCuc !== 'all' && r.buuCuc !== filterBuuCuc) return false;
      if (effectiveDates.length > 0 && !effectiveDates.includes(r.ngay)) return false;
      if (filterLoaiHang !== 'all' && r.loaiHang !== filterLoaiHang) return false;
      return true;
    });
  }, [dataset.gtcBuuCuc, filterBuuCuc, effectiveDates, filterLoaiHang]);

  const filteredGtcNv = useMemo(() => {
    return dataset.gtcNhanVien.filter(r => {
      if (filterBuuCuc !== 'all' && r.buuCuc !== filterBuuCuc) return false;
      if (effectiveDates.length > 0 && !effectiveDates.includes(r.ngay)) return false;
      if (!matchesStaffWorkStatus(r.maNV, r.tenNV, staffStatusFilter, staffStatusSets)) return false;
      return true;
    });
  }, [dataset.gtcNhanVien, filterBuuCuc, effectiveDates, staffStatusFilter, staffStatusSets]);

  const filteredHh = useMemo(() => {
    return dataset.hoaHongNgay.filter(r => {
      if (filterBuuCuc !== 'all' && r.tenBC !== filterBuuCuc) return false;
      if (effectiveDates.length > 0 && !effectiveDates.includes(r.ngay)) return false;
      if (!matchesStaffWorkStatus(r.maNV, r.tenNV, staffStatusFilter, staffStatusSets)) return false;
      return true;
    });
  }, [dataset.hoaHongNgay, filterBuuCuc, effectiveDates, staffStatusFilter, staffStatusSets]);

  const filteredGlt = useMemo(() => {
    const matched = dataset.tonDongGlt.filter(r => {
      if (filterBuuCuc !== 'all' && r.buuCuc !== filterBuuCuc) return false;
      return true;
    });
    return dedupeGltRecords(matched);
  }, [dataset.tonDongGlt, filterBuuCuc]);

  const filteredLc = useMemo(() => {
    const matched = dataset.tonDongLc.filter(r => {
      if (filterBuuCuc !== 'all' && r.tenBC !== filterBuuCuc) return false;
      return true;
    });
    return dedupeLcRecords(matched);
  }, [dataset.tonDongLc, filterBuuCuc]);

  // Compute KPIs
  const kpis = useMemo(() => {
    return calculateOverviewKPIs(filteredGtcBc, filteredGtcNv, filteredHh, filteredGlt, filteredLc);
  }, [filteredGtcBc, filteredGtcNv, filteredHh, filteredGlt, filteredLc]);

  // Executive Scope: Unified Pickup, Delivery & Return Metrics (Unique Orders vs Operational Events)
  const executiveScope = useMemo(() => {
    return calculateExecutiveOverviewScope(filteredGtcBc, filteredHh, filteredGlt, filteredLc);
  }, [filteredGtcBc, filteredHh, filteredGlt, filteredLc]);


  const poSummaries = useMemo(() => {
    return calculatePostOfficeSummaries(filteredGtcBc, filteredHh, filteredGlt, filteredLc);
  }, [filteredGtcBc, filteredHh, filteredGlt, filteredLc]);

  const empSummaries = useMemo(() => {
    return calculateEmployeeSummaries(filteredGtcNv, filteredHh);
  }, [filteredGtcNv, filteredHh]);

  // =========================================================================
  // BẢNG ĐÁNH GIÁ & NHẬN ĐỊNH VẬN HÀNH SẮC BÉN CỦA AREA MANAGER
  // TƯ DUY DATA ANALYST & OPERATIONS MANAGER: KHÔNG MÁY MÓC, BÓC TÁCH BẢN CHẤT SỐ LIỆU ĐANG LỌC
  // =========================================================================
  const poAssessments = useMemo(() => {
    return poSummaries.map(po => {
      const normMatch = (bcStr?: string) => {
        if (!bcStr) return false;
        const b = bcStr.trim();
        return b === po.buuCuc || (b === '(LAN) Cần Đước' && po.buuCuc === '(LAN) Cần Đước 1');
      };

      const poGtcRows = filteredGtcBc.filter(r => normMatch(r.buuCuc));
      const poNvRows = filteredGtcNv.filter(r => normMatch(r.buuCuc));
      const poStaffRows = dataset.nhanSu.filter(r => normMatch(r.buuCuc));
      const poGltRows = filteredGlt.filter(r => normMatch(r.buuCuc));
      const poLcRows = filteredLc.filter(r => normMatch(r.tenBC));

      const totalVol = po.volume;
      const tonGiaoTrongCa = po.tonGiaoTrongCa;
      const gtcRate = po.gtcRate;
      const assignedRate = po.assignedRate;
      const gltCount = po.gltBacklog;
      const lcCount = po.lcBacklog;
      const totalBacklog = gltCount + lcCount;
      // Tỷ lệ tồn kho Snapshot GLT so với sản lượng kỳ đang lọc (chỉ mang tính tham chiếu tải kho)
      const backlogRatio = totalVol > 0 ? (gltCount / totalVol) * 100 : 0;

      // Phân loại đơn tồn nhạy cảm SLA (tồn >192h, >120h) — đếm theo mã đơn duy nhất
      const overdue192h = new Set(
        poGltRows
          .filter(r => r.thoiGianTonDong === '192' || (r.canhBao && r.canhBao.includes('192')))
          .map(r => normalizeOrderId(r.maDonHang))
          .filter(Boolean)
      ).size;
      const overdue120h = new Set(
        poGltRows
          .filter(r => r.thoiGianTonDong === '120_192' || (r.canhBao && r.canhBao.includes('120')))
          .map(r => normalizeOrderId(r.maDonHang))
          .filter(Boolean)
      ).size;

      // Đơn LC > 24h & > 36h — đếm theo mã đơn duy nhất
      const lcHighHours = new Set(
        poLcRows
          .filter(r => {
            const tg = r.thoiGianTonDong || '';
            return tg.includes('24') || tg.includes('36') || tg.includes('48') || (r.canhBao && r.canhBao.includes('gấp'));
          })
          .map(r => normalizeOrderId(r.maDonHang))
          .filter(Boolean)
      ).size;

      // Nhân sự & Năng suất
      const totalStaff = poStaffRows.length || 1;
      const activeCouriers = new Set(poNvRows.map(r => r.maNV)).size;
      const attendancePct = totalStaff > 0 ? (activeCouriers / totalStaff) * 100 : 0;
      const ordersPerCourier = activeCouriers > 0 ? Math.round(po.sldGTC / activeCouriers) : 0;
      const costPerDeliveredOrder = po.sldGTC > 0 ? Math.round(po.totalSalary / po.sldGTC) : 0;

      // Ca 2 (Hàng Mới Ca 2)
      const ca2Rows = poGtcRows.filter(r => r.loaiHang === 'Hàng Mới Ca 2');
      const ca2Vol = ca2Rows.reduce((a, b) => a + (b.volume || 0), 0);
      const ca2Gtc = ca2Rows.reduce((a, b) => a + (b.sldGTC || 0), 0);
      const ca2Gan = ca2Rows.reduce((a, b) => a + (b.sldGan || 0), 0);
      const ca2Rate = ca2Vol > 0 ? (ca2Gtc / ca2Vol) * 100 : 0;
      const ca2RateOnGan = ca2Gan > 0 ? (ca2Gtc / ca2Gan) * 100 : 0;

      // Đánh giá chuyên sâu sắc bén (Real-world Operations Assessment)
      let roleTitle = '';
      let roleColor = '';
      let priorityText = '';
      let priorityColor = '';
      let diagnosisAnalysis = '';
      let amActionPlan = '';

      // TƯ DUY ĐIỀU HÀNH THỰC TẾ GHN:
      if (totalVol >= 35000 && gtcRate >= 66 && gltCount < 1500) {
        roleTitle = 'Trụ Cột Vận Hành (Pillar)';
        roleColor = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300';
        priorityText = 'Giữ Nhịp Vận Hành';
        priorityColor = 'bg-emerald-500 text-white';
        diagnosisAnalysis = `Đảm đương ${((totalVol / (filteredGtcBc.reduce((a,b)=>a+(b.volume||0),0)||1))*100).toFixed(0)}% sản lượng khu vực, %GTC đạt ${gtcRate.toFixed(1)}% (sát chuẩn GHN). Tỷ lệ gán tốt (${assignedRate.toFixed(1)}%), bưu tá giao đều (${ordersPerCourier} đơn/NV), chi phí lương hợp lý (${costPerDeliveredOrder.toLocaleString('vi-VN')}đ/đơn). Tồn kho kiểm soát tốt (${backlogRatio.toFixed(1)}% vol).`;
        amActionPlan = `Duy trì kỷ luật giao ca chiều. Điều phối viên giám sát dứt điểm ${overdue120h > 0 ? `${overdue120h} đơn chớm 120h` : 'đơn luân chuyển'} trước 18h hàng ngày. Sẵn sàng san tải tuyến cho các bưu cục lân cận khi cao điểm.`;
      } else if (gltCount >= 2000 || overdue192h > 0 || backlogRatio > 4) {
        roleTitle = 'Nghẽn Tồn Kho & Rủi Ro SLA (Bottleneck)';
        roleColor = 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300';
        priorityText = 'Can Thiệp Khẩn Cấp';
        priorityColor = 'bg-rose-600 text-white animate-pulse';
        diagnosisAnalysis = `Báo động đỏ về tồn kho: ${gltCount.toLocaleString('vi-VN')} đơn GLT + ${lcCount} LC, chiếm ${backlogRatio.toFixed(1)}% sản lượng. ${overdue192h > 0 ? `ĐẶC BIỆT CẢNH BÁO: Đang tồn ${overdue192h} đơn >192h vi phạm nghiêm trọng SLA sàn TMĐT!` : ''} Tỷ lệ giao ca 2 đạt ${ca2RateOnGan.toFixed(1)}% Gán (${ca2Rate.toFixed(1)}% Vol).`;
        amActionPlan = `CHỈ ĐẠO CỦA AM: 1) NVXL tập trung gán và push giao gấp 100% đơn 192h. 2) Đối với đơn 120h theo dõi và gửi riêng từng mã đơn cho bưu tá phụ trách. 3) Bắt buộc đủ Log gọi và POD chuẩn, nếu sai quy định xử lý nghiêm theo log thao tác.`;
      } else if (gtcRate < 64) {
        roleTitle = 'Chất Lượng Giao Thấp (Low GTC)';
        roleColor = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300';
        priorityText = 'Cần Thúc Đẩy Gấp';
        priorityColor = 'bg-amber-600 text-white';
        diagnosisAnalysis = `%GTC chỉ đạt ${gtcRate.toFixed(2)}% (thủng ngưỡng 70% tới ${(70 - gtcRate).toFixed(1)}%). Nguyên nhân: Năng lực chạy hàng Ca 2 đạt ${ca2RateOnGan.toFixed(1)}% Gán (${ca2Rate.toFixed(1)}% Vol), đồng thời tỷ lệ bưu tá đi làm thực tế đạt ${attendancePct.toFixed(0)}%, dẫn đến việc tuyến bị dồn tải vào các bưu tá còn lại.`;
        amActionPlan = `Rà soát ngay danh sách bưu tá vắng/nghỉ. Họp khẩn BCT và ĐPV tái phân bổ tuyến giao ca chiều. Kích hoạt thưởng nóng mốc Ca 2 để kích cầu năng suất giao tối thiểu 60% trước 20h.`;
      } else if (assignedRate < 90) {
        roleTitle = 'Chậm Trễ Khâu Gán Tuyến (Dispatch Lag)';
        roleColor = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300';
        priorityText = 'Tối Ưu Chia Tuyến';
        priorityColor = 'bg-blue-600 text-white';
        diagnosisAnalysis = `Tỷ lệ gán đơn chỉ đạt ${assignedRate.toFixed(1)}% (chuẩn ≥ 95%). Hàng đổ về kho nhưng bị om tại sàn chia chọn, bưu tá không có đơn để giao đúng khung giờ vàng (trước 9h sáng và 14h chiều), làm tăng leadtime lên ${po.leadtime.toFixed(1)}h.`;
        amActionPlan = `Yêu cầu ĐPV chốt ca bắn mã phân tuyến trước 8h30 sáng và 13h30 chiều. Tuyệt đối không để bưu tá chờ đơn hoặc ôm hàng không gán trên app.`;
      } else {
        roleTitle = 'Tuyến Gọn - Ổn Định (Agile)';
        roleColor = 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-200 border-slate-300';
        priorityText = 'Giám Sát Định Kỳ';
        priorityColor = 'bg-slate-600 text-white';
        diagnosisAnalysis = `Mô hình tuyến gọn, GTC đạt ${gtcRate.toFixed(1)}%, tỷ lệ gán ${assignedRate.toFixed(1)}%. Tồn kho giữ mức an toàn (${gltCount} đơn). Năng suất bình quân ${ordersPerCourier} đơn/NV, chi phí trên đơn tối ưu (${costPerDeliveredOrder.toLocaleString('vi-VN')}đ/đơn).`;
        amActionPlan = `Duy trì tiến độ hiện tại. Phối hợp với Điều Phối Khu Vực sẵn sàng nhận san tải 10-15% khối lượng từ các bưu cục đang quá tải vào các đợt Mega Sale sàn TMĐT.`;
      }

      return {
        buuCuc: po.buuCuc,
        volume: totalVol,
        tonGiaoTrongCa,
        hasGtcExceedsVolumeAnomaly: po.hasGtcExceedsVolumeAnomaly,
        gtcRate,
        gtcGap: gtcRate - 70,
        assignedRate,
        gltCount,
        lcCount,
        totalBacklog,
        backlogRatio,
        overdue192h,
        overdue120h,
        lcHighHours,
        totalStaff,
        activeCouriers,
        attendancePct,
        ordersPerCourier,
        costPerDeliveredOrder,
        ca2Vol,
        ca2Gtc,
        ca2Gan,
        ca2Rate,
        ca2RateOnGan,
        roleTitle,
        roleColor,
        priorityText,
        priorityColor,
        diagnosisAnalysis,
        amActionPlan
      };
    });
  }, [poSummaries, filteredGtcBc, filteredGtcNv, filteredGlt, filteredLc, dataset.nhanSu]);

  // =========================================================================
  // MA TRẬN SỨC KHỎE VẬN HÀNH TOÀN DIỆN 5 BƯU CỤC (OPERATIONAL BALANCED SCORECARD)
  // LOGIC CHUYÊN SÂU DATA ANALYST: TỔNG HỢP GTC, TỒN KHO, NHÂN SỰ, CA 2
  // =========================================================================
  const operationalScorecard = useMemo(() => {
    const targetPos = ['(LAN) Bến Lức', '(LAN) Cần Đước 1', '(LAN) Cần Giuộc', '(LAN) Phước Lý', '(LAN) Rạch Kiến', '(LAN) Tầm Vu', '(LAN) Tân Tập'];

    return targetPos.map(po => {
      const poGtc = filteredGtcBc.filter(r => r.buuCuc === po);
      const poGlt = filteredGlt.filter(r => r.buuCuc === po);
      const poLc = filteredLc.filter(r => r.tenBC === po);
      const poNs = dataset.nhanSu.filter(r => r.buuCuc === po);
      const poGtcNv = filteredGtcNv.filter(r => r.buuCuc === po);

      const totalVol = poGtc.reduce((a, b) => a + (b.volume || 0), 0);
      const totalGan = poGtc.reduce((a, b) => a + (b.sldGan || 0), 0);
      const totalGtc = poGtc.reduce((a, b) => a + (b.sldGTC || 0), 0);
      const gtcRate = totalVol > 0 ? (totalGtc / totalVol) * 100 : 0;
      const assignedRate = totalVol > 0 ? (totalGan / totalVol) * 100 : 0;
      const gtcGap = gtcRate - 70; // So sánh với mục tiêu chuẩn GHN 70%

      const gltCount = new Set(poGlt.map(r => normalizeOrderId(r.maDonHang)).filter(Boolean)).size;
      const lcCount = new Set(poLc.map(r => normalizeOrderId(r.maDonHang)).filter(Boolean)).size;
      const tonGiaoTrongCa = totalVol - totalGtc;
      const totalBacklog = gltCount + lcCount;
      const backlogRate = totalVol > 0 ? (gltCount / totalVol) * 100 : 0;

      // Nhân sự
      const totalStaff = poNs.length;
      const activeStaffInPeriod = new Set(poGtcNv.map(r => r.maNV)).size;
      const attendanceRate = totalStaff > 0 ? Math.min(100, (activeStaffInPeriod / totalStaff) * 100) : 0;

      // Ca 2
      const ca2Records = poGtc.filter(r => r.loaiHang === 'Hàng Mới Ca 2');
      const ca2Vol = ca2Records.reduce((a, b) => a + (b.volume || 0), 0);
      const ca2Gtc = ca2Records.reduce((a, b) => a + (b.sldGTC || 0), 0);
      const ca2Gan = ca2Records.reduce((a, b) => a + (b.sldGan || 0), 0);
      const ca2Rate = ca2Vol > 0 ? (ca2Gtc / ca2Vol) * 100 : 0;
      const ca2RateOnGan = ca2Gan > 0 ? (ca2Gtc / ca2Gan) * 100 : 0;

      // Điểm sức khỏe vận hành tổng hợp (0 - 100)
      const gtcScore = Math.min(45, (gtcRate / 70) * 45);
      const backlogScore = Math.max(0, 25 - (backlogRate * 3.5));
      const ganScore = Math.min(15, (assignedRate / 95) * 15);
      const ca2Score = Math.min(15, (ca2RateOnGan / 60) * 15);
      const healthScore = Math.min(100, Math.max(0, Math.round(gtcScore + backlogScore + ganScore + ca2Score)));

      let tier: 'A' | 'B' | 'C' | 'D' = 'B';
      let tierLabel = 'Hạng B • Ổn Định';
      let tierBadge = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700';

      if (healthScore >= 75) {
        tier = 'A';
        tierLabel = 'Hạng A • Xuất Sắc';
        tierBadge = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
      } else if (healthScore >= 65) {
        tier = 'B';
        tierLabel = 'Hạng B • Ổn Định';
        tierBadge = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700';
      } else if (healthScore >= 55) {
        tier = 'C';
        tierLabel = 'Hạng C • Cần Cải Thiện';
        tierBadge = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700';
      } else {
        tier = 'D';
        tierLabel = 'Hạng D • Báo Động';
        tierBadge = 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700';
      }

      // Phân loại Phân Vùng 4 Ô Chiến Lược (Strategic Quadrant)
      const isHighVol = totalVol >= 48000;
      const isHighGtc = gtcRate >= 66;

      let quadrant = '';
      let quadrantDesc = '';
      let actionDirective = '';

      if (isHighVol && isHighGtc) {
        quadrant = 'Khu Vực Dẫn Đầu (Leader)';
        quadrantDesc = 'Sản lượng lớn, tỷ lệ giao tốt. Bưu cục trụ cột của khu vực.';
        actionDirective = 'Duy trì năng suất, kiểm soát tồn cuối ngày.';
      } else if (isHighVol && !isHighGtc) {
        quadrant = 'Điểm Nghẽn Tải (Bottleneck)';
        quadrantDesc = 'Sản lượng quá tải, tồn kho cao dẫn tới tỷ lệ GTC bị kéo giảm.';
        actionDirective = 'Tăng tốc độ gán Ca 2, san tải tuyến và hỗ trợ bưu tá.';
      } else if (!isHighVol && isHighGtc) {
        quadrant = 'Tinh Gọn (Agile / Efficient)';
        quadrantDesc = 'Tuyến giao gọn gàng, tỷ lệ hoàn tất cao.';
        actionDirective = 'Tuyến gọn, sẵn sàng hỗ trợ tải cho bưu cục lân cận.';
      } else {
        quadrant = 'Cần Giám Sát (At Risk)';
        quadrantDesc = 'Sản lượng trung bình nhưng tỷ lệ hoàn tất chưa đạt chuẩn.';
        actionDirective = 'Rà soát bưu tá OFF, năng lực giao ca 2 và rút ngắn leadtime.';
      }

      return {
        buuCuc: po,
        totalVol,
        totalGan,
        assignedRate,
        totalGtc,
        tonGiaoTrongCa,
        gtcRate,
        gtcGap,
        totalBacklog,
        gltCount,
        lcCount,
        backlogRate,
        totalStaff,
        activeStaffInPeriod,
        attendanceRate,
        ca2Vol,
        ca2Gtc,
        ca2Gan,
        ca2Rate,
        ca2RateOnGan,
        healthScore,
        tier,
        tierLabel,
        tierBadge,
        quadrant,
        quadrantDesc,
        actionDirective
      };
    }).sort((a, b) => b.healthScore - a.healthScore);
  }, [filteredGtcBc, filteredGlt, filteredLc, dataset.nhanSu, filteredGtcNv]);

  // DAILY TRENDS (SORTED GẦN NHẤT ĐẾN XA NHẤT)
  const dailyTrends = useMemo(() => {
    return calculateDailyTrends(filteredGtcBc, filteredHh);
  }, [filteredGtcBc, filteredHh]);

  // CA 2 OPERATIONAL DATA FOR OVERVIEW TAB (GẦN NHẤT ĐẾN XA NHẤT)
  const ca2OperationalData = useMemo(() => {
    const dailyMap: Record<string, {
      ngay: string;
      displayDate: string;
      thu: string;
      volume: number;
      sldGan: number;
      sldGTC: number;
    }> = {};

    dataset.gtcBuuCuc.forEach(r => {
      if (r.loaiHang !== 'Hàng Mới Ca 2') return;
      if (filterBuuCuc !== 'all' && r.buuCuc !== filterBuuCuc) return;
      if (effectiveDates.length > 0 && !effectiveDates.includes(r.ngay)) return;

      const d = r.ngay;
      if (!dailyMap[d]) {
        dailyMap[d] = {
          ngay: d,
          displayDate: d.slice(0, 5),
          thu: r.thu || '',
          volume: 0,
          sldGan: 0,
          sldGTC: 0,
        };
      }
      dailyMap[d].volume += r.volume || 0;
      dailyMap[d].sldGan += r.sldGan || 0;
      dailyMap[d].sldGTC += r.sldGTC || 0;
    });

    const list = Object.values(dailyMap).map(item => {
      const chenhLech = item.volume - item.sldGan;
      const tonDong = item.volume - item.sldGTC;
      const rateGan = item.volume > 0 ? Number(((item.sldGan / item.volume) * 100).toFixed(2)) : 0;
      // Tách rõ %GTC Ca 2 / Volume (12,51%) và %GTC Ca 2 / Gán (66,17%)
      const rateGtc = item.volume > 0 ? Number(((item.sldGTC / item.volume) * 100).toFixed(2)) : 0;
      const rateGtcOnGan = item.sldGan > 0 ? Number(((item.sldGTC / item.sldGan) * 100).toFixed(2)) : 0;
      return {
        ...item,
        chenhLech,
        tonDong,
        rateGan,
        rateGtc,
        rateGtcOnGan,
      };
    });

    return list.sort((a, b) => {
      const [d1, m1, y1] = a.ngay.split('/').map(Number);
      const [d2, m2, y2] = b.ngay.split('/').map(Number);
      return new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime();
    });
  }, [dataset.gtcBuuCuc, filterBuuCuc, effectiveDates]);

  // Ca 2 Total Summary for KPI cards
  const ca2SummaryTotals = useMemo(() => {
    const totalVolume = ca2OperationalData.reduce((acc, r) => acc + r.volume, 0);
    const totalSldGan = ca2OperationalData.reduce((acc, r) => acc + r.sldGan, 0);
    const totalChenhLech = totalVolume - totalSldGan;
    const totalSldGTC = ca2OperationalData.reduce((acc, r) => acc + r.sldGTC, 0);
    const totalTonDong = totalVolume - totalSldGTC;
    const rateGan = totalVolume > 0 ? (totalSldGan / totalVolume) * 100 : 0;
    const rateGtc = totalVolume > 0 ? (totalSldGTC / totalVolume) * 100 : 0;
    const rateGtcOnGan = totalSldGan > 0 ? (totalSldGTC / totalSldGan) * 100 : 0;

    return {
      totalVolume,
      totalSldGan,
      totalChenhLech,
      totalSldGTC,
      totalTonDong,
      rateGan,
      rateGtc,
      rateGtcOnGan
    };
  }, [ca2OperationalData]);

  // Aging distribution for chart 8 (Đồng bộ theo filteredGlt)
  const agingData = useMemo(() => {
    const buckets: Record<string, number> = {
      '0_6h (Mới)': 0,
      '6_12h': 0,
      '12_24h': 0,
      '24_48h': 0,
      '48_72h': 0,
      '72_120h (Cảnh báo)': 0,
      '> 120h (Khẩn cấp)': 0
    };

    filteredGlt.forEach(r => {
      const a = r.thoiGianTonDong;
      if (a === '0_6') buckets['0_6h (Mới)']++;
      else if (a === '6_12') buckets['6_12h']++;
      else if (a === '12_24') buckets['12_24h']++;
      else if (a === '24_36' || a === '36_48') buckets['24_48h']++;
      else if (a === '48_72') buckets['48_72h']++;
      else if (a === '72_96' || a === '96_120') buckets['72_120h (Cảnh báo)']++;
      else if (a === '120_192' || a === '192') buckets['> 120h (Khẩn cấp)']++;
    });

    return Object.entries(buckets).map(([name, value]) => ({ name, value }));
  }, [filteredGlt]);

  const AGING_COLORS = ['#10B981', '#34D399', '#38BDF8', '#FBBF24', '#F97316', '#EF4444', '#991B1B'];

  // =========================================================================
  // CẢNH BÁO VẬN HÀNH TRỌNG YẾU DÀNH CHO AREA MANAGER (ĐỐI SOÁT ĐỘNG THEO BỘ LỌC)
  // LOGICS CHUYÊN SÂU DATA ANALYST: TỔNG HỢP TOÀN BỘ GTC, TỒN KHO, SLA >120H & NHÂN SỰ
  // =========================================================================
  const executiveOperationalAlerts = useMemo(() => {
    const isAll = filterBuuCuc === 'all';
    const allPos = ['(LAN) Bến Lức', '(LAN) Cần Đước 1', '(LAN) Cần Giuộc', '(LAN) Phước Lý', '(LAN) Rạch Kiến', '(LAN) Tầm Vu', '(LAN) Tân Tập'];

    // 1. Xác định nhãn ngữ cảnh thời gian đang lọc
    let timeLabel = 'Toàn kỳ ghi nhận';
    if (filterDates.length > 0) {
      timeLabel = filterDates.length === 1 
        ? `Ngày ${filterDates[0]}` 
        : `${filterDates.length} ngày chọn lọc (${filterDates.slice(0, 2).join(', ')}${filterDates.length > 2 ? '...' : ''})`;
    } else if (filterWeek !== 'all') {
      const w = availableWeeks.find(x => x.key === filterWeek);
      timeLabel = w ? w.label : filterWeek;
    } else if (filterMonth !== 'all') {
      const m = availableMonths.find(x => x.key === filterMonth);
      timeLabel = m ? m.label : filterMonth;
    }

    const loaiHangLabel = filterLoaiHang !== 'all' ? ` • ${filterLoaiHang}` : '';

    // 2. Tính toán hiệu suất chuẩn 7 bưu cục theo kỳ thời gian (để xếp hạng & đối soát tương quan)
    const regionalScorecard = allPos.map(po => {
      const poGtc = dataset.gtcBuuCuc.filter(r => {
        if (r.buuCuc !== po) return false;
        if (effectiveDates.length > 0 && !effectiveDates.includes(r.ngay)) return false;
        if (filterLoaiHang !== 'all' && r.loaiHang !== filterLoaiHang) return false;
        return true;
      });
      const poGlt = dedupeGltRecords(dataset.tonDongGlt.filter(r => r.buuCuc === po));
      const poLc = dedupeLcRecords(dataset.tonDongLc.filter(r => r.tenBC === po));
      const poNs = dataset.nhanSu.filter(r => r.buuCuc === po);
      const poGtcNv = dataset.gtcNhanVien.filter(r => {
        if (r.buuCuc !== po) return false;
        if (effectiveDates.length > 0 && !effectiveDates.includes(r.ngay)) return false;
        return true;
      });

      const totalVol = poGtc.reduce((a, b) => a + (b.volume || 0), 0);
      const totalGan = poGtc.reduce((a, b) => a + (b.sldGan || 0), 0);
      const totalGtc = poGtc.reduce((a, b) => a + (b.sldGTC || 0), 0);
      const gtcRate = totalVol > 0 ? (totalGtc / totalVol) * 100 : 0;
      const assignedRate = totalVol > 0 ? (totalGan / totalVol) * 100 : 0;
      const gtcGap = gtcRate - 70;

      const gltCount = new Set(poGlt.map(r => normalizeOrderId(r.maDonHang)).filter(Boolean)).size;
      const lcCount = new Set(poLc.map(r => normalizeOrderId(r.maDonHang)).filter(Boolean)).size;
      const totalBacklog = gltCount + lcCount;
      const backlogRate = totalVol > 0 ? (totalBacklog / totalVol) * 100 : 0;

      // Đơn khẩn cấp > 120h
      const urgent120h = poGlt.filter(r => r.thoiGianTonDong === '120_192' || r.thoiGianTonDong === '192').length;
      const ttsCount = poGlt.filter(r => r.canhBao && (r.canhBao.includes('TTS') || r.canhBao.includes('Trọng điểm'))).length;

      // Nhân sự & ca 2
      const totalStaff = poNs.length;
      const activeStaff = new Set(poGtcNv.map(r => r.maNV)).size;
      const attendanceRate = totalStaff > 0 ? Math.min(100, (activeStaff / totalStaff) * 100) : 0;

      const ca2Records = poGtc.filter(r => r.loaiHang === 'Hàng Mới Ca 2');
      const ca2Vol = ca2Records.reduce((a, b) => a + (b.volume || 0), 0);
      const ca2Gtc = ca2Records.reduce((a, b) => a + (b.sldGTC || 0), 0);
      const ca2Gan = ca2Records.reduce((a, b) => a + (b.sldGan || 0), 0);
      const ca2Rate = ca2Vol > 0 ? (ca2Gtc / ca2Vol) * 100 : 0;
      const ca2RateOnGan = ca2Gan > 0 ? (ca2Gtc / ca2Gan) * 100 : 0;

      // Sức khỏe
      const gtcScore = Math.min(45, (gtcRate / 70) * 45);
      const backlogScore = Math.max(0, 25 - (backlogRate * 3.5));
      const ganScore = Math.min(15, (assignedRate / 95) * 15);
      const ca2Score = Math.min(15, (ca2RateOnGan / 60) * 15);
      const healthScore = Math.min(100, Math.max(0, Math.round(gtcScore + backlogScore + ganScore + ca2Score)));

      let tierLabel = 'Hạng B • Ổn Định';
      let tierBadge = 'bg-blue-600 text-white';
      if (healthScore >= 75) {
        tierLabel = 'Hạng A • Xuất Sắc';
        tierBadge = 'bg-emerald-600 text-white';
      } else if (healthScore >= 65) {
        tierLabel = 'Hạng B • Ổn Định';
        tierBadge = 'bg-blue-600 text-white';
      } else if (healthScore >= 55) {
        tierLabel = 'Hạng C • Cần Cải Thiện';
        tierBadge = 'bg-amber-600 text-white';
      } else {
        tierLabel = 'Hạng D • Báo Động';
        tierBadge = 'bg-rose-600 text-white';
      }

      return {
        buuCuc: po,
        totalVol,
        totalGan,
        assignedRate,
        totalGtc,
        gtcRate,
        gtcGap,
        totalBacklog,
        gltCount,
        lcCount,
        urgent120h,
        ttsCount,
        totalStaff,
        activeStaff,
        attendanceRate,
        ca2Vol,
        ca2Gtc,
        ca2Gan,
        ca2Rate,
        ca2RateOnGan,
        healthScore,
        tierLabel,
        tierBadge
      };
    });

    // Sắp xếp theo %GTC và HealthScore
    const sortedByGtc = [...regionalScorecard].sort((a, b) => a.gtcRate - b.gtcRate);
    const sortedByHealth = [...regionalScorecard].sort((a, b) => b.healthScore - a.healthScore);

    // 3. Phân tích Tồn đọng trong phạm vi bộ lọc đang áp dụng
    const currentGlt = filteredGlt;
    const currentLc = filteredLc;
    const currentBacklog = currentGlt.length + currentLc.length;
    const urgent120_192 = currentGlt.filter(r => r.thoiGianTonDong === '120_192').length;
    const urgentOver192 = currentGlt.filter(r => r.thoiGianTonDong === '192').length;
    const totalUrgent120h = urgent120_192 + urgentOver192;
    const ttsCountFiltered = currentGlt.filter(r => r.canhBao && (r.canhBao.includes('TTS') || r.canhBao.includes('Trọng điểm'))).length;
    const donGiaoTon = currentGlt.filter(r => r.loaiDon === 'Giao').length;
    const donLayTon = currentGlt.filter(r => r.loaiDon === 'Lấy').length;
    const chuaCoChuyenDi = currentGlt.filter(r => r.trangThai && r.trangThai.toLowerCase().includes('chưa có chuyến đi')).length;

    // Tìm bưu cục giữ nhiều đơn >120h nhất
    const urgentBcMap: Record<string, number> = {};
    currentGlt.filter(r => r.thoiGianTonDong === '120_192' || r.thoiGianTonDong === '192').forEach(r => {
      urgentBcMap[r.buuCuc] = (urgentBcMap[r.buuCuc] || 0) + 1;
    });
    const topUrgentBc = Object.entries(urgentBcMap).sort((a, b) => b[1] - a[1])[0] || [null, 0];

    // 4. Phân tích Nhân viên hiệu suất thấp trong phạm vi bộ lọc
    const empMap: Record<string, {
      maNV: string;
      tenNV: string;
      buuCuc: string;
      tongDon: number;
      tongDonGTC: number;
      soNgay: number;
    }> = {};

    filteredGtcNv.forEach(r => {
      if (!r.maNV) return;
      if (!empMap[r.maNV]) {
        empMap[r.maNV] = {
          maNV: r.maNV,
          tenNV: r.tenNV || r.maNV,
          buuCuc: r.buuCuc,
          tongDon: 0,
          tongDonGTC: 0,
          soNgay: 0
        };
      }
      empMap[r.maNV].tongDon += r.tongDon || 0;
      empMap[r.maNV].tongDonGTC += r.tongDonGTC || 0;
      empMap[r.maNV].soNgay += 1;
    });

    const empList = Object.values(empMap).map(e => ({
      ...e,
      gtcRate: e.tongDon > 0 ? Number(((e.tongDonGTC / e.tongDon) * 100).toFixed(1)) : 0
    }));

    // Lọc nhân sự có sản lượng (>= 30 đơn) nhưng %GTC < 60%
    const lowPerfCouriers = empList
      .filter(e => e.tongDon >= 30 && e.gtcRate < 60)
      .sort((a, b) => a.gtcRate - b.gtcRate);

    // Bưu tá xuất sắc nhất (để tuyên dương nếu không có bưu tá yếu)
    const topPerfCouriers = empList
      .filter(e => e.tongDon >= 50)
      .sort((a, b) => b.gtcRate - a.gtcRate);

    // 5. Phân tích Ca 2 trong phạm vi bộ lọc
    const ca2RecordsFiltered = filteredGtcBc.filter(r => r.loaiHang === 'Hàng Mới Ca 2');
    const ca2VolFiltered = ca2RecordsFiltered.reduce((a, b) => a + (b.volume || 0), 0);
    const ca2GtcFiltered = ca2RecordsFiltered.reduce((a, b) => a + (b.sldGTC || 0), 0);
    const ca2GanFiltered = ca2RecordsFiltered.reduce((a, b) => a + (b.sldGan || 0), 0);
    const ca2RateFiltered = ca2VolFiltered > 0 ? (ca2GtcFiltered / ca2VolFiltered) * 100 : 0;
    const ca2RateOnGanFiltered = ca2GanFiltered > 0 ? (ca2GtcFiltered / ca2GanFiltered) * 100 : 0;

    // =========================================================================
    // CASE A: BỘ LỌC ĐANG CHỌN "TẤT CẢ 5 BƯU CỤC" (TOÀN KHU VỰC LONG AN)
    // =========================================================================
    if (isAll) {
      const worstBc = sortedByGtc[0];
      const totalAreaGlt = regionalScorecard.reduce((a, b) => a + b.gltCount, 0);

      // Thẻ 1: Điểm Nóng & Bưu Cục Nghẽn Tải Toàn Khu Vực
      const card1 = {
        title: worstBc && worstBc.gtcRate < 65 
          ? `🔴 Điểm Nóng: Bưu Cục ${worstBc.buuCuc}` 
          : `⚖️ Bưu Cục Cần Bứt Phá: ${worstBc?.buuCuc || 'Khu vực'}`,
        badge: worstBc ? worstBc.tierLabel : 'Đang rà soát',
        badgeColor: worstBc && worstBc.healthScore < 60 ? 'bg-rose-600 text-white' : 'bg-amber-600 text-white',
        content: worstBc ? (
          <span>
            Volume: <b>{worstBc.totalVol.toLocaleString('vi-VN')} đơn</b> nhưng %GTC chỉ đạt <b>{worstBc.gtcRate.toFixed(2)}%</b> ({worstBc.gtcGap >= 0 ? `+${worstBc.gtcGap.toFixed(1)}%` : `${worstBc.gtcGap.toFixed(1)}%`} so với chuẩn 70%). Đang giữ tới <b>{worstBc.gltCount.toLocaleString('vi-VN')} đơn tồn GLT</b> ({totalAreaGlt > 0 ? ((worstBc.gltCount / totalAreaGlt) * 100).toFixed(1) : 0}% toàn khu vực) và <b>{worstBc.lcCount} đơn tồn LC</b>!
          </span>
        ) : 'Đang tổng hợp dữ liệu...',
        directive: worstBc 
          ? `Chỉ đạo AM: Yêu cầu Bưu cục trưởng ${worstBc.buuCuc} san tải ngay các tuyến quá tải, đôn đốc gán hàng Ca 2 đạt tối thiểu 95% và chốt xử lý trước 14h.`
          : 'Chỉ đạo AM: Giữ vững nhịp độ khai thác, kiểm soát tồn cuối ngày.'
      };

      // Thẻ 2: Cảnh Báo Tồn Đọng Rủi Ro Cao & SLA (>120h, Trọng Điểm TTS)
      const card2 = {
        title: totalUrgent120h > 0 
          ? `⚠️ ${totalUrgent120h.toLocaleString('vi-VN')} Đơn Tồn Khẩn Cấp Quá Hạn > 120h` 
          : `✅ Kiểm Soát Tồn Quá Hạn Xuất Sắc (0 đơn > 120h)`,
        badge: totalUrgent120h > 100 ? 'Báo động đỏ SLA' : totalUrgent120h > 0 ? 'Cảnh báo SLA' : 'Kiểm soát tốt',
        badgeColor: totalUrgent120h > 100 ? 'bg-rose-600 text-white' : totalUrgent120h > 0 ? 'bg-amber-600 text-white' : 'bg-emerald-600 text-white',
        content: totalUrgent120h > 0 ? (
          <span>
            Tại Sheet Tồn đọng GLT có <b>{urgent120_192} đơn</b> từ 120-192h và <b>{urgentOver192} đơn</b> &gt; 192h chưa giải phóng. {topUrgentBc[0] ? <span>Dồn ứ nhiều nhất tại <b>{topUrgentBc[0]} ({topUrgentBc[1]} đơn)</b>.</span> : ''} Khu vực còn có <b>{ttsCountFiltered.toLocaleString('vi-VN')} đơn Trọng điểm TTS</b> và <b>{currentLc.length} đơn tồn LC</b>.
          </span>
        ) : (
          <span>
            Kho hàng 7 bưu cục kiểm soát tốt, không phát sinh đơn quá hạn khẩn cấp &gt; 120h. Tổng tồn kho hiện tại gồm <b>{currentGlt.length.toLocaleString('vi-VN')} đơn GLT</b> ({donGiaoTon} giao tồn, {donLayTon} lấy tồn) và <b>{currentLc.length} đơn LC</b>.
          </span>
        ),
        directive: topUrgentBc[0] && totalUrgent120h > 0
          ? `Chỉ đạo AM: Chỉ đạo BCT ${topUrgentBc[0]} và Điều phối kho mở kiểm đếm vật lý, phát dứt điểm hoặc hoàn tất biên bản bồi thường trong ca 1.`
          : 'Chỉ đạo AM: Kiểm soát chặt chẽ hàng luân chuyển liên bưu cục và giải phóng đơn lấy tồn trong ngày.'
      };

      // Thẻ 3: Điểm Nghẽn Nhân Sự & Giao Hàng Ca 2
      const lowCount = lowPerfCouriers.length;
      const card3 = {
        title: lowCount > 0 
          ? `👷 ${lowCount} Bưu Tá Hiệu Suất Thấp (< 60% GTC)` 
          : `💪 Đội Ngũ Bưu Tá Vận Hành Đạt Chuẩn`,
        badge: lowCount > 3 ? 'Cần can thiệp gấp' : lowCount > 0 ? 'Đôn đốc tuyến' : 'Tích cực',
        badgeColor: lowCount > 3 ? 'bg-rose-600 text-white' : lowCount > 0 ? 'bg-orange-600 text-white' : 'bg-emerald-600 text-white',
        content: lowCount > 0 ? (
          <span>
            Ghi nhận {lowCount} bưu tá giao thấp: {lowPerfCouriers.slice(0, 3).map((e, idx) => (
              <span key={e.maNV}>
                <b>{e.tenNV}</b> ({e.gtcRate}%, {e.buuCuc.replace('(LAN) ', '')}){idx < Math.min(lowCount, 3) - 1 ? ', ' : ''}
              </span>
            ))}{lowCount > 3 ? ` và ${lowCount - 3} nhân sự khác` : ''}. Tỷ lệ hoàn tất Hàng Mới Ca 2 khu vực đạt <b>{ca2RateOnGanFiltered.toFixed(1)}% GTC/Gán</b> ({ca2RateOnGanFiltered >= 60 ? 'Đạt chuẩn ≥60%' : 'Chưa đạt mốc 60%'}, đạt <b>{ca2RateFiltered.toFixed(1)}% / Volume</b>).
          </span>
        ) : (
          <span>
            Toàn bộ bưu tá đều đạt %GTC &ge; 60%. Dẫn đầu năng suất: {topPerfCouriers.slice(0, 2).map((e, idx) => (
              <span key={e.maNV}><b>{e.tenNV}</b> ({e.gtcRate}% - {e.tongDon} đơn){idx === 0 ? ', ' : ''}</span>
            ))}. Tỷ lệ giao Ca 2 đạt <b>{ca2RateOnGanFiltered.toFixed(1)}% GTC/Gán</b> ({ca2RateFiltered.toFixed(1)}% Vol &bull; {ca2GtcFiltered.toLocaleString('vi-VN')}/{ca2GanFiltered.toLocaleString('vi-VN')} đơn).
          </span>
        ),
        directive: lowCount > 0 
          ? 'Chỉ đạo AM: Yêu cầu Trưởng bưu cục trực tiếp đi tuyến kiểm tra bưu tá giao yếu, nghiêm cấm tình trạng bưu tá ôm đơn không phát.'
          : 'Chỉ đạo AM: Tiếp tục duy trì chính sách thưởng hoa hồng khuyến khích bưu tá xuất chuyến Ca 2.'
      };

      return {
        scopeTitle: `TOÀN DIỆN KHU VỰC (5 BƯU CỤC LONG AN) • ${timeLabel.toUpperCase()}${loaiHangLabel.toUpperCase()}`,
        statusBadge: kpis.gtcRateTotal >= 65 ? 'Vận hành Ổn định' : 'Vận hành Cần Tăng Tốc',
        statusColor: kpis.gtcRateTotal >= 65 ? 'text-emerald-700 bg-emerald-100 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300' : 'text-rose-700 bg-rose-100 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300',
        summaryPill: (
          <span>
            Volume: <b>{kpis.totalVolume.toLocaleString('vi-VN')}</b> &bull; %GTC: <b>{kpis.gtcRateTotal.toFixed(2)}%</b> ({kpis.gtcRateTotal >= 70 ? `+${(kpis.gtcRateTotal - 70).toFixed(1)}%` : `${(kpis.gtcRateTotal - 70).toFixed(1)}%`} vs chuẩn) &bull; Tồn kho: <b>{currentBacklog.toLocaleString('vi-VN')}</b> đơn &bull; Quá hạn &gt;120h: <b>{totalUrgent120h}</b> đơn
          </span>
        ),
        cards: [card1, card2, card3]
      };
    }

    // =========================================================================
    // CASE B: BỘ LỌC ĐANG CHỌN 1 BƯU CỤC CỤ THỂ (ví dụ: (LAN) Cần Đước 1, (LAN) Rạch Kiến, ...)
    // =========================================================================
    const targetPoStats = regionalScorecard.find(p => p.buuCuc === filterBuuCuc);
    const poRank = sortedByHealth.findIndex(p => p.buuCuc === filterBuuCuc) + 1;
    const poLowPerfCouriers = lowPerfCouriers.filter(e => e.buuCuc === filterBuuCuc);
    const poTopPerfCouriers = topPerfCouriers.filter(e => e.buuCuc === filterBuuCuc);

    // Thẻ 1: Sức Khỏe & Vị Thế Vận Hành Của Riêng Bưu Cục Này
    const card1 = {
      title: targetPoStats 
        ? `🏢 Bưu Cục ${filterBuuCuc}: ${targetPoStats.tierLabel}` 
        : `🏢 Bưu Cục ${filterBuuCuc}`,
      badge: targetPoStats ? `Hạng #${poRank}/7 BC (${targetPoStats.healthScore}/100đ)` : 'Chi tiết BC',
      badgeColor: targetPoStats?.tierBadge || 'bg-blue-600 text-white',
      content: targetPoStats ? (
        <span>
          Sản lượng kỳ này: <b>{targetPoStats.totalVol.toLocaleString('vi-VN')} đơn</b>. Tỷ lệ %GTC đạt <b>{targetPoStats.gtcRate.toFixed(2)}%</b> ({targetPoStats.gtcGap >= 0 ? `+${targetPoStats.gtcGap.toFixed(1)}% vượt chuẩn` : `${targetPoStats.gtcGap.toFixed(1)}% so với chuẩn 70%`}). Tỷ lệ gán hàng đạt <b>{targetPoStats.assignedRate.toFixed(1)}%</b>. Bưu cục hiện đứng thứ <b>#{poRank}/7 bưu cục</b> toàn khu vực Long An.
        </span>
      ) : 'Đang tính toán số liệu...',
      directive: targetPoStats && targetPoStats.gtcGap < 0
        ? `Chỉ đạo AM: Yêu cầu Bưu cục trưởng ${filterBuuCuc} họp khẩn buổi trưa, đẩy nhanh tiến độ xuất chuyến 2 và hỗ trợ các tuyến có tỷ lệ giao thấp.`
        : `Chỉ đạo AM: Biểu dương ban điều hành ${filterBuuCuc}, duy trì tỷ lệ gán hàng trên 95% và giải phóng hàng tồn cuối ngày.`
    };

    // Thẻ 2: Kiểm Soát Tồn Kho & Rủi Ro SLA Của Bưu Cục Này
    const card2 = {
      title: totalUrgent120h > 0 
        ? `⚠️ ${totalUrgent120h} Đơn Quá Hạn > 120h Tại Bưu Cục` 
        : `✅ Kho Bãi Sạch Sẽ (0 đơn quá hạn > 120h)`,
      badge: totalUrgent120h > 20 ? 'Báo động kho BC' : totalUrgent120h > 0 ? 'Cần giải phóng' : 'Kho đạt chuẩn',
      badgeColor: totalUrgent120h > 20 ? 'bg-rose-600 text-white' : totalUrgent120h > 0 ? 'bg-amber-600 text-white' : 'bg-emerald-600 text-white',
      content: (
        <span>
          Tổng tồn đọng tại kho: <b>{currentBacklog.toLocaleString('vi-VN')} đơn</b> ({currentGlt.length} GLT &bull; {currentLc.length} Luân chuyển LC). {totalUrgent120h > 0 ? (
            <span>Trong đó có <b>{totalUrgent120h} đơn quá hạn &gt; 120h</b> ({urgent120_192} đơn từ 120-192h, {urgentOver192} đơn &gt; 192h) và <b>{ttsCountFiltered} đơn Trọng điểm TTS</b> có nguy cơ trễ SLA đối tác.</span>
          ) : (
            <span>Không có đơn quá hạn khẩn cấp &gt; 120h. Cơ cấu tồn gồm <b>{donGiaoTon} đơn giao tồn</b>, <b>{donLayTon} đơn lấy tồn</b> và <b>{chuaCoChuyenDi} đơn chưa xuất chuyến</b>.</span>
          )}
        </span>
      ),
      directive: totalUrgent120h > 0
        ? `Chỉ đạo AM: Yêu cầu BCT ${filterBuuCuc} lập danh sách kiểm tra vật lý ngay 16h, phân loại lý do tồn và giao dứt điểm trong ngày.`
        : `Chỉ đạo AM: Đôn đốc nhân viên điều phối gán hết ${donGiaoTon} đơn giao tồn cho các bưu tá có năng lực tải còn trống.`
    };

    // Thẻ 3: Đội Ngũ Bưu Tá & Hiệu Quả Giao Ca 2 Tại Bưu Cục Này
    const poLowCount = poLowPerfCouriers.length;
    const card3 = {
      title: poLowCount > 0 
        ? `👷 ${poLowCount} Bưu Tá Cần Đôn Đốc (%GTC < 60%)` 
        : `💪 Đội Ngũ Bưu Tá Bưu Cục Vận Hành Tốt`,
      badge: `Chuyên cần: ${targetPoStats?.attendanceRate.toFixed(0) || 0}%`,
      badgeColor: (targetPoStats?.attendanceRate || 0) >= 90 ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white',
      content: (
        <span>
          Chuyên cần: <b>{targetPoStats?.activeStaff || 0}/{targetPoStats?.totalStaff || 0} NV</b> đi làm ({targetPoStats?.attendanceRate.toFixed(0)}%). Hiệu quả Ca 2: <b>{targetPoStats?.ca2RateOnGan.toFixed(1)}% GTC/Gán</b> ({targetPoStats?.ca2Rate.toFixed(1)}% Vol &bull; {targetPoStats?.ca2Gtc.toLocaleString('vi-VN')}/{targetPoStats?.ca2Gan.toLocaleString('vi-VN')} đơn). {poLowCount > 0 ? (
            <span>Nhân viên giao thấp: {poLowPerfCouriers.map((e, idx) => (
              <span key={e.maNV}>
                <b>{e.tenNV}</b> ({e.gtcRate}% - {e.tongDon} đơn){idx < poLowCount - 1 ? ', ' : ''}
              </span>
            ))}.</span>
          ) : poTopPerfCouriers.length > 0 ? (
            <span>Bưu tá xuất sắc tiêu biểu: {poTopPerfCouriers.slice(0, 2).map((e, idx) => (
              <span key={e.maNV}><b>{e.tenNV}</b> ({e.gtcRate}% - {e.tongDon} đơn){idx === 0 ? ', ' : ''}</span>
            ))}. Không có bưu tá nào giao dưới 60%.</span>
          ) : 'Chưa ghi nhận dữ liệu bưu tá phát sinh sản lượng trong kỳ.'}
        </span>
      ),
      directive: poLowCount > 0
        ? `Chỉ đạo AM: Yêu cầu Trưởng bưu cục kèm cặp ${poLowPerfCouriers[0]?.tenNV || 'nhân viên'}, kiểm tra tỷ lệ kết nối người nhận và tái phân tuyến hợp lý.`
        : `Chỉ đạo AM: Duy trì chuyên cần ca 2 và đảm bảo tỷ lệ xuất chuyến 2 đạt trên 85%.`
    };

    return {
      scopeTitle: `ĐỐI SOÁT BƯU CỤC: ${filterBuuCuc.toUpperCase()} • ${timeLabel.toUpperCase()}${loaiHangLabel.toUpperCase()}`,
      statusBadge: targetPoStats ? targetPoStats.tierLabel : 'Đang xử lý',
      statusColor: targetPoStats && targetPoStats.healthScore >= 75 
        ? 'text-emerald-700 bg-emerald-100 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300' 
        : targetPoStats && targetPoStats.healthScore >= 65
        ? 'text-blue-700 bg-blue-100 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300'
        : 'text-amber-700 bg-amber-100 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300',
      summaryPill: (
        <span>
          Volume: <b>{targetPoStats?.totalVol.toLocaleString('vi-VN') || 0}</b> &bull; %GTC: <b>{targetPoStats?.gtcRate.toFixed(2) || 0}%</b> ({targetPoStats && targetPoStats.gtcGap >= 0 ? `+${targetPoStats.gtcGap.toFixed(1)}%` : `${targetPoStats?.gtcGap.toFixed(1) || 0}%`} vs chuẩn) &bull; Tồn kho: <b>{currentBacklog.toLocaleString('vi-VN')}</b> đơn &bull; Quá hạn &gt;120h: <b>{totalUrgent120h}</b> đơn
        </span>
      ),
      cards: [card1, card2, card3]
    };
  }, [
    filterBuuCuc,
    filterMonth,
    filterWeek,
    filterDates,
    filterLoaiHang,
    effectiveDates,
    filteredGtcBc,
    filteredGtcNv,
    filteredGlt,
    filteredLc,
    dataset.gtcBuuCuc,
    dataset.gtcNhanVien,
    dataset.tonDongGlt,
    dataset.tonDongLc,
    dataset.nhanSu,
    kpis,
    availableWeeks,
    availableMonths
  ]);

  
  // =========================================================================
  // MA TRẬN TUỔI TỒN ĐỌNG × BƯU CỤC (BACKLOG AGING × POST OFFICE MATRIX)
  // =========================================================================
  const backlogAgingMatrix = useMemo(() => {
    return buuCucOptions.map(bc => {
      const bcGlt = filteredGlt.filter(r => r.buuCuc === bc);
      const under72 = bcGlt.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) < 72).length;
      const from72to120 = bcGlt.filter(r => {
        const h = parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0;
        return h >= 72 && h < 120;
      }).length;
      const from120to192 = bcGlt.filter(r => {
        const h = parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0;
        return h >= 120 && h <= 192;
      }).length;
      const over192 = bcGlt.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) > 192).length;
      const totalGlt = bcGlt.length;

      const bcLc = filteredLc.filter(r => r.tenBC === bc);
      const totalLc = bcLc.length;
      const lcWarning = bcLc.filter(r => {
        const h = parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0;
        return h >= 36 && h <= 48;
      }).length;
      const lcOverdue = bcLc.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) > 48).length;

      const totalBacklog = totalGlt + totalLc;
      const poSummary = poSummaries.find(p => p.buuCuc === bc);
      const vol = poSummary?.volume || 0;
      const backlogRate = vol > 0 ? (totalBacklog / vol * 100) : 0;

      let riskLevel = 'Tốt (An toàn)';
      let riskBadge = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
      if (over192 > 0 || lcOverdue > 0) {
        riskLevel = 'Báo động (>192h)';
        riskBadge = 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 font-black';
      } else if (from120to192 > 0 || lcWarning > 0 || backlogRate > 5) {
        riskLevel = 'Cảnh báo (120-192h)';
        riskBadge = 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold';
      }

      return {
        buuCuc: bc,
        totalBacklog,
        totalGlt,
        under72,
        from72to120,
        from120to192,
        over192,
        totalLc,
        lcWarning,
        lcOverdue,
        backlogRate,
        riskLevel,
        riskBadge
      };
    });
  }, [buuCucOptions, filteredGlt, filteredLc, poSummaries]);

  // =========================================================================
  // UNIFIED DRILL-DOWN MODAL STATE & OPERATIONAL EVENT HANDLERS
  // =========================================================================
  const [drillDownState, setDrillDownState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle?: string;
    appliedFilters: { label: string; value: string }[];
    data: any[];
    columns: DrillDownColumn<any>[];
    summaryKpis?: DrillDownSummaryKpi[];
    exportFileName: string;
    searchPlaceholder?: string;
  }>({
    isOpen: false,
    title: '',
    data: [],
    columns: [],
    appliedFilters: [],
    exportFileName: 'GHN_DrillDown'
  });

  const closeDrillDown = () => {
    setDrillDownState(prev => ({ ...prev, isOpen: false }));
  };

  const handleDrillDownVolume = () => {
    // Chuẩn hóa trước khi render: bổ sung assignedRate, gtcRate dạng số an toàn
    const safeVolumeData = filteredGtcBc.map((row) => {
      const volume = Number(row.volume) || 0;
      const sldGan = Number(row.sldGan) || 0;
      const sldGTC = Number(row.sldGTC) || 0;
      return {
        ...row,
        volume,
        sldGan,
        sldGTC,
        assignedRate: volume > 0 ? (sldGan / volume) * 100 : 0,
        gtcRate: volume > 0 ? (sldGTC / volume) * 100 : 0,
      };
    });

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Sản Lượng Volume Vận Hành',
      subtitle: `Phạm vi: ${filterBuuCuc === 'all' ? 'Toàn bộ 7 bưu cục Long An' : filterBuuCuc} • ${effectiveDates.length} ngày`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Thời gian', value: filterMonth !== 'all' ? `Tháng ${filterMonth}` : 'Toàn bộ kỳ' }
      ],
      data: safeVolumeData,
      columns: [
        { key: 'ngay', header: 'Ngày', align: 'center', sortable: true },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'loaiHang', header: 'Loại Hàng / Ca', align: 'left', sortable: true },
        { key: 'volume', header: 'Volume Nhập', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.volume), exportValue: (r: any) => safeToFixed(r.volume, 0) },
        { key: 'sldGan', header: 'SLĐ Gán', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.sldGan), exportValue: (r: any) => safeToFixed(r.sldGan, 0) },
        { key: 'assignedRate', header: '% Gán', align: 'right', sortable: true, render: (r: any) => safeFormatPercent(r.assignedRate, 1), exportValue: (r: any) => safeToFixed(r.assignedRate, 1) },
        { key: 'sldGTC', header: 'SLĐ GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold text-emerald-600 dark:text-emerald-400">{safeFormatNumber(r.sldGTC)}</span>, exportValue: (r: any) => safeToFixed(r.sldGTC, 0) },
        { key: 'gtcRate', header: '% GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold">{safeFormatPercent(r.gtcRate, 1)}</span>, exportValue: (r: any) => safeToFixed(r.gtcRate, 1) }
      ],
      summaryKpis: [
        { label: 'Tổng Volume', value: kpis.totalVolume.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-orange-600' },
        { label: 'Tổng SLĐ Gán', value: kpis.totalSldGan.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-blue-600' },
        { label: 'Tổng SLĐ GTC', value: kpis.totalSldGTC.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-emerald-600' },
        { label: '% GTC Chuẩn', value: kpis.gtcRateTotal.toFixed(2) + '%', colorClass: 'text-purple-600' }
      ],
      exportFileName: `GHN_Volume_Drilldown_${filterBuuCuc}`
    });
  };

  const handleDrillDownGtc = () => {
    // Chuẩn hóa trước khi render: bổ sung gtcRate, sldChuyenTra / tonDong an toàn
    const safeGtcData = filteredGtcBc.map((row) => {
      const volume = Number(row.volume) || 0;
      const sldGTC = Number(row.sldGTC) || 0;
      const sldGan = Number(row.sldGan) || 0;
      const chuyenTra = Number((row as any).sldChuyenTra || (row as any).tonDong || 0);
      return {
        ...row,
        volume,
        sldGTC,
        sldGan,
        gtcRate: volume > 0 ? (sldGTC / volume) * 100 : 0,
        sldChuyenTra: chuyenTra,
      };
    });

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Giao Thành Công (GTC)',
      subtitle: `Phạm vi: ${filterBuuCuc === 'all' ? 'Toàn bộ 7 bưu cục Long An' : filterBuuCuc} • Công thức chuẩn %GTC = SUM(SLĐ GTC) / SUM(Volume)`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Chỉ số', value: '% GTC Chuẩn: ' + kpis.gtcRateTotal.toFixed(2) + '%' }
      ],
      data: safeGtcData,
      columns: [
        { key: 'ngay', header: 'Ngày', align: 'center', sortable: true },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'loaiHang', header: 'Loại Hàng / Ca', align: 'left', sortable: true },
        { key: 'sldGTC', header: 'SLĐ GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold text-emerald-600 dark:text-emerald-400">{safeFormatNumber(r.sldGTC)}</span>, exportValue: (r: any) => safeToFixed(r.sldGTC, 0) },
        { key: 'volume', header: 'Volume Nhập', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.volume), exportValue: (r: any) => safeToFixed(r.volume, 0) },
        { key: 'gtcRate', header: '% GTC Dòng', align: 'right', sortable: true, render: (r: any) => <span className="font-bold">{safeFormatPercent(r.gtcRate, 1)}</span>, exportValue: (r: any) => safeToFixed(r.gtcRate, 1) },
        { key: 'sldChuyenTra', header: 'Chuyển Trả / Tồn', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.sldChuyenTra), exportValue: (r: any) => safeToFixed(r.sldChuyenTra, 0) }
      ],
      summaryKpis: [
        { label: 'Tổng GTC', value: kpis.totalSldGTC.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-emerald-600' },
        { label: '% GTC Chuẩn', value: kpis.gtcRateTotal.toFixed(2) + '%', colorClass: 'text-purple-600' },
        { label: 'Khoảng cách vs Chuẩn 70%', value: (kpis.gtcRateTotal - 70).toFixed(1) + '%', colorClass: kpis.gtcRateTotal >= 70 ? 'text-emerald-600' : 'text-rose-600' }
      ],
      exportFileName: `GHN_GTC_Drilldown_${filterBuuCuc}`
    });
  };

  const handleDrillDownGltBacklog = () => {
    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Danh Sách Đơn Tồn Đọng GLT (Giao - Lấy - Trả)',
      subtitle: `Phát hiện: ${filteredGlt.length.toLocaleString('vi-VN')} đơn tồn GLT thực tế`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Phân loại', value: 'GLT Backlog' }
      ],
      data: filteredGlt,
      columns: [
        { key: 'maDonHang', header: 'Mã Đơn Hàng', align: 'left', sortable: true, render: (r: any) => <span className="font-mono font-bold text-orange-600">{r.maDonHang || '-'}</span> },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'tenNhanVien', header: 'Bưu Tá Phụ Trách', align: 'left', sortable: true, render: (r: any) => r.tenNhanVien || 'Chưa gán' },
        { key: 'loaiDon', header: 'Loại Đơn', align: 'center', sortable: true },
        { key: 'trangThai', header: 'Trạng Thái', align: 'left', sortable: true },
        { key: 'thoiGianTonDong', header: 'Giờ Tồn', align: 'right', sortable: true, render: (r: any) => <span className="font-bold">{r.thoiGianTonDong || 0}h</span> },
        { key: 'canhBao', header: 'Cảnh Báo', align: 'center', sortable: true, render: (r: any) => {
          const h = parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0;
          return (
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              h > 192 ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' :
              h >= 120 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
              'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {r.canhBao || 'Bình thường'}
            </span>
          );
        }}
      ],
      summaryKpis: [
        { label: 'Tổng Đơn Tồn GLT', value: filteredGlt.length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-rose-600' },
        { label: 'Tồn ≥ 120h', value: filteredGlt.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) >= 120).length + ' đơn', colorClass: 'text-amber-600' },
        { label: 'Tồn > 192h', value: filteredGlt.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) > 192).length + ' đơn', colorClass: 'text-rose-700' }
      ],
      exportFileName: `GHN_TonDong_GLT_Drilldown_${filterBuuCuc}`
    });
  };

  const handleDrillDownLcBacklog = () => {
    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Đơn Tồn Đọng Luân Chuyển (LC)',
      subtitle: `Tổng cộng ${filteredLc.length} đơn tồn kho luân chuyển`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Phân loại', value: 'LC Backlog' }
      ],
      data: filteredLc,
      columns: [
        { key: 'maDonHang', header: 'Mã Đơn Hàng', align: 'left', sortable: true, render: (r: any) => <span className="font-mono font-bold text-blue-600">{r.maDonHang || '-'}</span> },
        { key: 'tenBC', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'loaiDon', header: 'Loại Đơn', align: 'center', sortable: true },
        { key: 'trangThai', header: 'Trạng Thái', align: 'left', sortable: true },
        { key: 'thoiGianTonDong', header: 'Giờ Tồn', align: 'right', sortable: true, render: (r: any) => <span className="font-bold">{r.thoiGianTonDong || 0}h</span> },
        { key: 'canhBao', header: 'Cảnh Báo', align: 'center', sortable: true, render: (r: any) => {
          const h = parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0;
          return (
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              h > 48 ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' :
              h >= 36 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
              'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {r.canhBao || 'Bình thường'}
            </span>
          );
        }}
      ],
      summaryKpis: [
        { label: 'Tổng Đơn Tồn LC', value: filteredLc.length + ' đơn', colorClass: 'text-blue-600' },
        { label: 'Tồn ≥ 36h', value: filteredLc.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) >= 36).length + ' đơn', colorClass: 'text-amber-600' }
      ],
      exportFileName: 'GHN_TonDong_LC_Drilldown'
    });
  };

  const handleDrillDownOverdue = () => {
    const overdueList = filteredGlt.filter(r => (parseFloat(String(r.thoiGianTonDong || '0').replace(/[^0-9.]/g, '')) || 0) >= 120);
    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Danh Sách Đơn Tồn Quá Hạn Khẩn Cấp (≥120h)',
      subtitle: 'Cảnh báo SLA: Cần can thiệp ngay để phòng ngừa khiếu nại và vi phạm cam kết',
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Ngưỡng tuổi tồn', value: '≥ 120 giờ' }
      ],
      data: overdueList,
      columns: [
        { key: 'maDonHang', header: 'Mã Đơn', align: 'left', sortable: true, render: (r: any) => <span className="font-mono font-bold text-red-600">{r.maDonHang || '-'}</span> },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'tenNhanVien', header: 'Bưu Tá', align: 'left', sortable: true, render: (r: any) => r.tenNhanVien || 'Chưa gán' },
        { key: 'sdtNhanVien', header: 'SĐT Bưu Tá', align: 'center', sortable: true, render: (r: any) => r.sdtNhanVien || '-' },
        { key: 'thoiGianTonDong', header: 'Giờ Tồn', align: 'right', sortable: true, render: (r: any) => <span className="font-black text-rose-600">{r.thoiGianTonDong || 0}h</span> },
        { key: 'trangThai', header: 'Trạng Thái', align: 'left', sortable: true },
        { key: 'canhBao', header: 'Mức Cảnh Báo', align: 'center', sortable: true, render: (r: any) => (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
            {r.canhBao || 'Quá hạn khẩn cấp'}
          </span>
        )}
      ],
      summaryKpis: [
        { label: 'Số Đơn Quá Hạn', value: overdueList.length + ' đơn', colorClass: 'text-rose-600' },
        { label: 'Nguy cơ đền bù', value: 'Cao', colorClass: 'text-rose-700' }
      ],
      exportFileName: `GHN_Overdue_Drilldown_${filterBuuCuc}`
    });
  };

  const handleDrillDownSalary = () => {
    // Chuẩn hóa trước khi render: map donGTC, donLTC, tongLuong an toàn
    const safeSalaryData = filteredHh.map((row) => {
      const tongLuong = Number(row.tongLuong || (row as any).luongHHNgay) || 0;
      const donGTC = Number((row as any).donGiaoTinhLuong ?? (row as any).donGTC) || 0;
      const donLTC = Number((row as any).donLayTinhLuong ?? (row as any).donLTC) || 0;
      return {
        ...row,
        tongLuong,
        donGTC,
        donLTC
      };
    });

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Hoa Hồng & Quỹ Lương Quản Trị',
      subtitle: `Tổng lương ghi nhận: ${kpis.totalSalary.toLocaleString('vi-VN')} VNĐ`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Phân hệ', value: 'Hoa Hồng Ngày' }
      ],
      data: safeSalaryData,
      columns: [
        { key: 'ngay', header: 'Ngày', align: 'center', sortable: true },
        { key: 'tenBC', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'maNV', header: 'Mã NV', align: 'center', sortable: true },
        { key: 'tenNV', header: 'Tên Nhân Viên', align: 'left', sortable: true },
        { key: 'tongLuong', header: 'Tổng Lương (VNĐ)', align: 'right', sortable: true, render: (r: any) => <span className="font-bold text-emerald-600">{safeFormatNumber(r.tongLuong)}đ</span>, exportValue: (r: any) => safeToFixed(r.tongLuong, 0) },
        { key: 'donGTC', header: 'Đơn GTC', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.donGTC), exportValue: (r: any) => safeToFixed(r.donGTC, 0) },
        { key: 'donLTC', header: 'Đơn LTC', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.donLTC), exportValue: (r: any) => safeToFixed(r.donLTC, 0) }
      ],
      summaryKpis: [
        { label: 'Tổng Quỹ Lương', value: kpis.totalSalary.toLocaleString('vi-VN') + ' đ', colorClass: 'text-emerald-600' },
        { label: 'Số Lượt Chi Lương', value: filteredHh.length.toLocaleString('vi-VN') + ' lượt', colorClass: 'text-slate-700' }
      ],
      exportFileName: `GHN_HoaHong_Drilldown_${filterBuuCuc}`
    });
  };

  const handleDrillDownEmployees = () => {
    // Chuẩn hóa trước khi render: map chuyenDi, nangSuatTB an toàn
    const safeEmpData = empSummaries.map((row) => {
      const tongDon = Number(row.tongDon) || 0;
      const tongDonGTC = Number(row.tongDonGTC) || 0;
      const gtcRate = tongDon > 0 ? (tongDonGTC / tongDon) * 100 : 0;
      const soChuyenDi = Number((row as any).chuyenDi ?? (row as any).soChuyenDi) || 1;
      const workDays = Number((row as any).workDays) || 1;
      const nangSuatTB = workDays > 0 ? Math.round(tongDon / workDays) : tongDon;
      return {
        ...row,
        tongDon,
        tongDonGTC,
        gtcRate,
        soChuyenDi,
        nangSuatTB
      };
    });

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Danh Sách Bưu Tá & Hiệu Suất Giao Hàng',
      subtitle: `Tổng số bưu tá: ${safeEmpData.length} nhân sự`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Phân hệ', value: 'GTC Nhân Viên' }
      ],
      data: safeEmpData,
      columns: [
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'maNV', header: 'Mã NV', align: 'center', sortable: true },
        { key: 'tenNV', header: 'Tên Bưu Tá', align: 'left', sortable: true },
        { key: 'tongDon', header: 'Tổng Đơn', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.tongDon), exportValue: (r: any) => safeToFixed(r.tongDon, 0) },
        { key: 'tongDonGTC', header: 'SLĐ GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold text-emerald-600">{safeFormatNumber(r.tongDonGTC)}</span>, exportValue: (r: any) => safeToFixed(r.tongDonGTC, 0) },
        { key: 'gtcRate', header: '% GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold">{safeFormatPercent(r.gtcRate, 1)}</span>, exportValue: (r: any) => safeToFixed(r.gtcRate, 1) },
        { key: 'soChuyenDi', header: 'Chuyến Đi', align: 'center', sortable: true, render: (r: any) => safeFormatNumber(r.soChuyenDi), exportValue: (r: any) => safeToFixed(r.soChuyenDi, 0) },
        { key: 'nangSuatTB', header: 'Năng Suất TB', align: 'right', sortable: true, render: (r: any) => `${safeToFixed(r.nangSuatTB, 0)} đơn/ngày`, exportValue: (r: any) => safeToFixed(r.nangSuatTB, 0) }
      ],
      summaryKpis: [
        { label: 'Tổng Bưu Tá', value: safeEmpData.length + ' NV', colorClass: 'text-purple-600' },
        { label: 'Bưu Tá Đạt Chuẩn (≥70%)', value: safeEmpData.filter(e => e.gtcRate >= 70).length + ' NV', colorClass: 'text-emerald-600' },
        { label: 'Bưu Tá Dưới Chuẩn (<60%)', value: safeEmpData.filter(e => e.gtcRate < 60).length + ' NV', colorClass: 'text-rose-600' }
      ],
      exportFileName: `GHN_NhanVien_Drilldown_${filterBuuCuc}`
    });
  };

  const handleDrillDownPostOffice = (buuCucName: string) => {
    const poGtcRows = dataset.gtcBuuCuc.filter(r => r.buuCuc === buuCucName && (effectiveDates.length === 0 || effectiveDates.includes(r.ngay)));
    const poGltRows = dedupeGltRecords(dataset.tonDongGlt.filter(r => r.buuCuc === buuCucName));
    const poSummary = poSummaries.find(p => p.buuCuc === buuCucName);

    setDrillDownState({
      isOpen: true,
      title: `Drill-Down Chi Tiết Vận Hành: ${buuCucName}`,
      subtitle: `Sản lượng: ${(poSummary?.volume || 0).toLocaleString('vi-VN')} đơn • %GTC: ${(poSummary?.gtcRate || 0).toFixed(2)}% • Tồn GLT: ${poGltRows.length.toLocaleString('vi-VN')} đơn`,
      appliedFilters: [
        { label: 'Bưu cục', value: buuCucName },
        { label: 'Thời gian', value: filterMonth !== 'all' ? `Tháng ${filterMonth}` : 'Toàn bộ thời gian' }
      ],
      // Chuẩn hóa schema trước khi render: nguồn Sheets lưu tiLeGan/tiLeGTC dạng chuỗi,
      // trong khi bảng Drill-down cần assignedRate/gtcRate dạng number.
      data: poGtcRows.map((row) => {
        const volume = Number(row.volume) || 0;
        const sldGan = Number(row.sldGan) || 0;
        const sldGTC = Number(row.sldGTC) || 0;
        return {
          ...row,
          volume,
          sldGan,
          sldGTC,
          assignedRate: volume > 0 ? (sldGan / volume) * 100 : 0,
          gtcRate: volume > 0 ? (sldGTC / volume) * 100 : 0,
        };
      }),
      columns: [
        { key: 'ngay', header: 'Ngày', align: 'center', sortable: true },
        { key: 'loaiHang', header: 'Loại Hàng / Ca', align: 'left', sortable: true },
        { key: 'volume', header: 'Volume Nhập', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.volume), exportValue: (r: any) => safeToFixed(r.volume, 0) },
        { key: 'sldGan', header: 'SLĐ Gán', align: 'right', sortable: true, render: (r: any) => safeFormatNumber(r.sldGan), exportValue: (r: any) => safeToFixed(r.sldGan, 0) },
        { key: 'assignedRate', header: '% Gán', align: 'right', sortable: true, render: (r: any) => safeFormatPercent(r.assignedRate, 1), exportValue: (r: any) => safeToFixed(r.assignedRate, 1) },
        { key: 'sldGTC', header: 'SLĐ GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold text-emerald-600 dark:text-emerald-400">{safeFormatNumber(r.sldGTC)}</span>, exportValue: (r: any) => safeToFixed(r.sldGTC, 0) },
        { key: 'gtcRate', header: '% GTC', align: 'right', sortable: true, render: (r: any) => <span className="font-bold">{safeFormatPercent(r.gtcRate, 1)}</span>, exportValue: (r: any) => safeToFixed(r.gtcRate, 1) }
      ],
      summaryKpis: [
        { label: 'Volume Bưu Cục', value: (poSummary?.volume || 0).toLocaleString('vi-VN') + ' đơn', colorClass: 'text-orange-600' },
        { label: 'GTC Bưu Cục', value: (poSummary?.sldGTC || 0).toLocaleString('vi-VN') + ' đơn', colorClass: 'text-emerald-600' },
        { label: '% GTC Chuẩn', value: (poSummary?.gtcRate || 0).toFixed(2) + '%', colorClass: 'text-purple-600' },
        { label: 'Tồn GLT Thực Tế', value: poGltRows.length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-rose-600' }
      ],
      exportFileName: `GHN_ChiTiet_${buuCucName.replace(/[^a-zA-Z0-9]/g, '_')}`
    });
  };

  const handleDrillDownUniqueBacklog = () => {
    const gltList = filteredGlt.map(r => ({
      ...r,
      nghiepVu: r.loaiDon === 'Lấy' ? 'LẤY' : r.loaiDon === 'Trả' ? 'TRẢ' : 'GIAO',
      nguonKho: 'Tồn GLT'
    }));
    const lcList = filteredLc.map(r => ({
      ...r,
      buuCuc: r.tenBC,
      nghiepVu: r.loaiDon && r.loaiDon.toLowerCase().includes('trả') ? 'TRẢ' : 'GIAO',
      nguonKho: 'Tồn LC'
    }));
    const combined = [...gltList, ...lcList];

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Toàn Bộ Đơn Hàng Duy Nhất (Unique Backlog Orders)',
      subtitle: `Tổng cộng ${combined.length.toLocaleString('vi-VN')} đơn hàng duy nhất đang tồn kho được định danh bằng mã đơn`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Tập dữ liệu', value: 'GLT (10.928) + LC (284)' },
        { label: 'Mức xác minh', value: 'VERIFIED' }
      ],
      data: combined,
      columns: [
        { key: 'maDonHang', header: 'Mã Đơn Hàng', align: 'center', sortable: true, render: (r: any) => <span className="font-mono font-bold text-orange-600 dark:text-orange-400">{r.maDonHang || '-'}</span> },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'nghiepVu', header: 'Nghiệp Vụ', align: 'center', sortable: true, render: (r: any) => {
          const isPickup = r.nghiepVu === 'LẤY';
          const isReturn = r.nghiepVu === 'TRẢ';
          return (
            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
              isPickup ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
              isReturn ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
              'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
            }`}>
              {r.nghiepVu}
            </span>
          );
        }},
        { key: 'loaiDon', header: 'Phân Loại Đơn', align: 'center', sortable: true },
        { key: 'nguonKho', header: 'Nguồn Kho', align: 'center', sortable: true, render: (r: any) => <span className="font-semibold text-xs">{r.nguonKho}</span> },
        { key: 'trangThai', header: 'Trạng Thái', align: 'left', sortable: true },
        { key: 'thoiGianTonDong', header: 'Giờ Tồn', align: 'center', sortable: true, render: (r: any) => <span className="font-bold">{r.thoiGianTonDong || '0'}h</span> },
        { key: 'canhBao', header: 'Cảnh Báo', align: 'center', sortable: true, render: (r: any) => (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {r.canhBao || 'Bình thường'}
          </span>
        )}
      ],
      summaryKpis: [
        { label: 'Tổng Đơn Duy Nhất', value: combined.length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-orange-600' },
        { label: 'Tồn Lấy (Pickup)', value: combined.filter(r => r.nghiepVu === 'LẤY').length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-emerald-600' },
        { label: 'Tồn Giao (Delivery)', value: combined.filter(r => r.nghiepVu === 'GIAO').length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-orange-600' },
        { label: 'Tồn Trả (Return)', value: combined.filter(r => r.nghiepVu === 'TRẢ').length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-blue-600' }
      ],
      exportFileName: `GHN_DonDuyNhat_Backlog_${filterBuuCuc}`
    });
  };

  const handleDrillDownPickupAssigned = () => {
    const pickupRows = filteredHh
      .filter(r => (r.soDonGanLay || 0) > 0 || (r.donLayTinhLuong || 0) > 0)
      .map(r => {
        const ganLay = Number(r.soDonGanLay) || 0;
        const layTC = Number(r.donLayTinhLuong) || 0;
        const tiLeLTC = ganLay > 0 ? (layTC / ganLay) * 100 : 0;
        return {
          ...r,
          ganLay,
          layTC,
          tiLeLTC
        };
      });

    const totalGan = pickupRows.reduce((a, b) => a + b.ganLay, 0);
    const totalTC = pickupRows.reduce((a, b) => a + b.layTC, 0);
    const overallRate = totalGan > 0 ? (totalTC / totalGan) * 100 : 0;

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Nghiệp Vụ Lấy Hàng Bưu Tá (Pickup Tasks)',
      subtitle: `Tổng cộng ${totalGan.toLocaleString('vi-VN')} lượt gán lấy • ${totalTC.toLocaleString('vi-VN')} lượt lấy TC • %LTC: ${overallRate.toFixed(1)}%`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Nguồn', value: 'Hoa hồng ngày (gid=17496552)' },
        { label: 'Trạng thái', value: 'PARTIALLY VERIFIED' }
      ],
      data: pickupRows,
      columns: [
        { key: 'ngay', header: 'Ngày', align: 'center', sortable: true },
        { key: 'buuCucRaw', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'maNV', header: 'Mã NV', align: 'center', sortable: true, render: (r: any) => <span className="font-mono text-xs">{r.maNV}</span> },
        { key: 'tenNV', header: 'Tên Bưu Tá', align: 'left', sortable: true, render: (r: any) => <span className="font-semibold">{r.tenNV}</span> },
        { key: 'ganLay', header: 'Số Đơn Gán Lấy', align: 'center', sortable: true, render: (r: any) => safeFormatNumber(r.ganLay), exportValue: (r: any) => safeToFixed(r.ganLay, 0) },
        { key: 'layTC', header: 'Đơn Lấy Tính Lương', align: 'center', sortable: true, render: (r: any) => <span className="font-bold text-emerald-600 dark:text-emerald-400">{safeFormatNumber(r.layTC)}</span>, exportValue: (r: any) => safeToFixed(r.layTC, 0) },
        { key: 'tiLeLTC', header: '% Lấy Thành Công', align: 'center', sortable: true, render: (r: any) => <span className="font-bold text-emerald-700 dark:text-emerald-300">{safeFormatPercent(r.tiLeLTC, 1)}</span>, exportValue: (r: any) => safeToFixed(r.tiLeLTC, 1) },
        { key: 'layTbNgay', header: 'Lấy TB/Ngày', align: 'center', sortable: true, render: (r: any) => safeFormatNumber(r.layTbNgay), exportValue: (r: any) => safeToFixed(r.layTbNgay, 0) }
      ],
      summaryKpis: [
        { label: 'Tổng Lượt Gán Lấy', value: totalGan.toLocaleString('vi-VN') + ' lượt', colorClass: 'text-emerald-600' },
        { label: 'Lấy Thành Công', value: totalTC.toLocaleString('vi-VN') + ' lượt', colorClass: 'text-emerald-700' },
        { label: '% LTC Bưu Tá', value: overallRate.toFixed(1) + '%', colorClass: 'text-emerald-600' },
        { label: 'Bưu Tá Có Lấy Hàng', value: new Set(pickupRows.map(r => r.maNV)).size + ' NV', colorClass: 'text-purple-600' }
      ],
      exportFileName: `GHN_NghiepVu_LayHang_${filterBuuCuc}`
    });
  };

  const handleDrillDownPickupBacklog = () => {
    const pickupBacklog = filteredGlt.filter(r => r.loaiDon === 'Lấy');
    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Đơn Tồn Đọng Lấy Hàng (Pickup Backlog)',
      subtitle: `Tổng cộng ${pickupBacklog.length.toLocaleString('vi-VN')} đơn hàng cần lấy đang tồn kho`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Loại đơn', value: 'Lấy (GLT)' }
      ],
      data: pickupBacklog,
      columns: [
        { key: 'maDonHang', header: 'Mã Đơn Hàng', align: 'center', sortable: true, render: (r: any) => <span className="font-mono font-bold text-emerald-600">{r.maDonHang || '-'}</span> },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'khachHang', header: 'Khách Hàng', align: 'center', sortable: true },
        { key: 'phuongXa', header: 'Phường / Xã', align: 'left', sortable: true },
        { key: 'trangThai', header: 'Trạng Thái', align: 'left', sortable: true },
        { key: 'thoiGianTonDong', header: 'Giờ Tồn', align: 'center', sortable: true, render: (r: any) => <span className="font-bold">{r.thoiGianTonDong || '0'}h</span> },
        { key: 'canhBao', header: 'Cảnh Báo', align: 'center', sortable: true, render: (r: any) => (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {r.canhBao || 'Bình thường'}
          </span>
        )}
      ],
      summaryKpis: [
        { label: 'Tổng Tồn Lấy', value: pickupBacklog.length.toLocaleString('vi-VN') + ' đơn', colorClass: 'text-emerald-600' },
        { label: 'Khách Hàng Lấy', value: new Set(pickupBacklog.map(r => r.khachHang)).size + ' đối tác', colorClass: 'text-blue-600' }
      ],
      exportFileName: `GHN_TonDong_LayHang_${filterBuuCuc}`
    });
  };

  const handleDrillDownReturnBacklog = () => {
    const gltReturn = filteredGlt.filter(r => r.loaiDon === 'Trả').map(r => ({ ...r, nguon: 'Tồn GLT' }));
    const lcReturn = filteredLc.filter(r => r.loaiDon && r.loaiDon.toLowerCase().includes('trả')).map(r => ({ ...r, buuCuc: r.tenBC, nguon: 'Tồn LC' }));
    const returnList = [...gltReturn, ...lcReturn];

    setDrillDownState({
      isOpen: true,
      title: 'Drill-Down Chi Tiết: Đơn Tồn Đọng Trả Hàng (Return Backlog)',
      subtitle: `Tổng cộng ${returnList.length} đơn hàng trả đang tồn kho (${gltReturn.length} GLT + ${lcReturn.length} LC)`,
      appliedFilters: [
        { label: 'Bưu cục', value: filterBuuCuc === 'all' ? 'Tất cả 7 bưu cục' : filterBuuCuc },
        { label: 'Phân loại', value: 'Trả Hàng (Return)' }
      ],
      data: returnList,
      columns: [
        { key: 'maDonHang', header: 'Mã Đơn Hàng', align: 'center', sortable: true, render: (r: any) => <span className="font-mono font-bold text-blue-600">{r.maDonHang || '-'}</span> },
        { key: 'buuCuc', header: 'Bưu Cục', align: 'left', sortable: true },
        { key: 'nguon', header: 'Nguồn Kho', align: 'center', sortable: true, render: (r: any) => <span className="font-semibold text-xs">{r.nguon}</span> },
        { key: 'loaiDon', header: 'Loại Đơn', align: 'center', sortable: true },
        { key: 'trangThai', header: 'Trạng Thái', align: 'left', sortable: true },
        { key: 'thoiGianTonDong', header: 'Giờ Tồn', align: 'center', sortable: true, render: (r: any) => <span className="font-bold">{r.thoiGianTonDong || '0'}h</span> },
        { key: 'canhBao', header: 'Cảnh Báo', align: 'center', sortable: true, render: (r: any) => (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {r.canhBao || 'Bình thường'}
          </span>
        )}
      ],
      summaryKpis: [
        { label: 'Tổng Tồn Trả', value: returnList.length + ' đơn', colorClass: 'text-blue-600' },
        { label: 'Tồn Trả GLT', value: gltReturn.length + ' đơn', colorClass: 'text-blue-500' },
        { label: 'Tồn Luân Chuyển Trả', value: lcReturn.length + ' đơn', colorClass: 'text-indigo-600' }
      ],
      exportFileName: `GHN_TonDong_TraHang_${filterBuuCuc}`
    });
  };


  return (
    <div className="p-3 sm:p-4 md:p-5 max-w-7xl mx-auto space-y-3.5 sm:space-y-4">
      {/* =========================================================================
          CỐ ĐỊNH & THU GỌN: HEADER ĐIỀU HÀNH & BỘ LỌC TOÀN DIỆN CHO TASK TỔNG QUAN
          ========================================================================= */}
      {/* HÀNG 1: HEADER COMPACT (Breadcrumb + Tiêu đề + Badges + Sibling Nav - Tự cuộn đi) */}
      <div className="bg-white dark:bg-slate-850 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-2xs px-3 sm:px-3.5 py-1.5 sm:py-2 transition-all">
        {/* 1.1. Breadcrumb siêu gọn (16-20px) */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[10px] sm:text-[10.5px] font-bold text-slate-500 dark:text-slate-400 flex-wrap leading-none mb-1">
          <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 inline-block"></span>
            GHN Khu Vực Long An
          </span>
          <ChevronRight className="w-2.5 h-2.5 text-slate-400" />
          <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
            <LayoutDashboard className="w-2.5 h-2.5 text-orange-500" />
            VẬN HÀNH &amp; GTC
          </span>
          <ChevronRight className="w-2.5 h-2.5 text-slate-400" />
          <span className="text-orange-600 dark:text-orange-400 font-extrabold flex items-center gap-1 bg-orange-50 dark:bg-orange-950/40 px-1.5 py-0.2 rounded border border-orange-200 dark:border-orange-800/60">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-600 animate-ping"></span>
            TỔNG QUAN
          </span>
        </nav>

        {/* 1.2. Page Title + Live Badge + BI Center + SubTitle (Trái) & Tab cùng nhóm (Phải) (35-42px) */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          {/* Tiêu đề & Mô tả */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-orange-600 to-amber-500 text-white flex items-center justify-center shadow-2xs shrink-0">
              <LayoutDashboard className="w-3.5 h-3.5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h1 className="text-xs sm:text-[13.5px] font-black text-slate-900 dark:text-white uppercase tracking-tight whitespace-nowrap leading-tight">
                  TỔNG QUAN (BI CONTROL CENTER)
                </h1>
                {/* Badge Trạng thái LIVE / SNAPSHOT */}
                <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9px] font-black text-white shadow-2xs ${
                  syncStatus?.source === 'LIVE_SHEETS' ? 'bg-emerald-600' : 'bg-amber-600'
                }`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  {syncStatus?.source === 'LIVE_SHEETS' ? 'LIVE' : 'SNAPSHOT'}
                </span>
                {/* Badge BI Center */}
                <span className="px-1.5 py-0.2 rounded-md text-[9px] font-black bg-orange-100 text-orange-800 dark:bg-orange-950/80 dark:text-orange-300 border border-orange-300/60 dark:border-orange-800/60">
                  BI Center
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight line-clamp-1 mt-0.5">
                Trung tâm chỉ huy điều hành vĩ mô &amp; cảnh báo trọng yếu 7 bưu cục Long An
              </p>
            </div>
          </div>

          {/* Các tab cùng nhóm (Đưa sang bên phải) */}
          <div className="flex items-center gap-1 text-xs font-bold shrink-0">
            <span className="text-[10px] text-slate-400 mr-1 hidden xl:inline">Cùng nhóm:</span>
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-orange-600 text-white shadow-2xs transition-all cursor-pointer flex items-center gap-1"
            >
              <span>Tổng Quan</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bao_cao_gtc_bc')}
              className="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer flex items-center gap-1"
            >
              <span>Báo Cáo Ngày</span>
              <span className="px-1 py-0.1 rounded text-[8px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold">
                Live
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gtc_buu_cuc')}
              className="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer flex items-center gap-1"
            >
              <span>GTC Bưu Cục</span>
              <span className="px-1 py-0.1 rounded text-[8px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                7 BC
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gtc_nhan_vien')}
              className="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer flex items-center gap-1"
            >
              <span>GTC Bưu Tá</span>
              <span className="px-1 py-0.1 rounded text-[8px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                {new Set(dataset.gtcNhanVien.map(r => r.maNV)).size || 72} NV
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* HÀNG 2: GLOBAL FILTER COMPACT (STICKY ON SCROLL - Chiều cao 34-38px) */}
      <div className="sticky top-0 z-30 bg-slate-100/95 dark:bg-slate-900/95 backdrop-blur-md pt-0.5 pb-1 transition-all">
        <div 
          className="bg-white dark:bg-slate-850 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-2xs px-2.5 sm:px-3 py-1 flex items-center gap-1.5 sm:gap-2 text-xs overflow-x-auto lg:overflow-visible no-scrollbar min-h-[34px] max-h-[38px]" 
          ref={filterBarRef}
        >
          {/* Nhãn Lọc */}
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-bold text-[10.5px] uppercase tracking-wider shrink-0 h-[30px]">
            <Filter className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            <span className="hidden sm:inline">Lọc:</span>
          </div>

          {/* 1. Lọc Bưu Cục */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-slate-400 text-[10.5px] font-bold hidden md:inline">BC:</span>
            <select
              value={filterBuuCuc}
              onChange={e => {
                const val = e.target.value;
                lastPushedBcRef.current = val;
                setFilterBuuCuc(val);
                setSelectedBuuCucGlobal(val);
              }}
              className="h-[30px] sm:h-[32px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] rounded-lg px-2 py-0.5 font-semibold focus:ring-1 focus:ring-orange-500 focus:outline-none cursor-pointer shadow-2xs"
              title="Lọc theo bưu cục"
            >
              <option value="all">Tất cả 7 bưu cục</option>
              {buuCucOptions.map(b => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Lọc Trạng Thái NV (Đang làm / Nghỉ việc) */}
          <StaffStatusFilterSelect value={staffStatusFilter} onChange={setStaffStatusFilter} compact />

          {/* 2. Lọc Tháng Dạng Cuộn */}
          <div className="relative inline-block text-left shrink-0">
            <button
              type="button"
              onClick={() => setOpenDropdown(prev => prev === 'month' ? null : 'month')}
              className={`h-[30px] sm:h-[32px] inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer shadow-2xs whitespace-nowrap ${
                activeMonthKey !== 'all'
                  ? 'bg-orange-50 dark:bg-orange-950/60 border-orange-500 text-orange-900 dark:text-orange-200 ring-1 ring-orange-500 font-bold'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:bg-white'
              }`}
              title="Nhấn để mở danh sách dạng cuộn và chọn Tháng vận hành"
            >
              <Calendar className="w-3 h-3 text-orange-600 shrink-0" />
              <span>
                {activeMonthKey === 'all' 
                  ? 'Tất cả tháng' 
                  : availableMonths.find(m => m.key === activeMonthKey)?.label || activeMonthKey}
              </span>
              <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 shrink-0 ${openDropdown === 'month' ? 'rotate-180 text-orange-600' : ''}`} />
            </button>

            {/* Popover Dạng Cuộn Chọn Tháng */}
            {openDropdown === 'month' && (
              <div className="absolute left-0 mt-1 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 z-50 p-2 space-y-1 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-1 px-1 border-b border-slate-100 dark:border-slate-700">
                  <span className="font-bold text-slate-900 dark:text-white text-[11px] uppercase tracking-wide">
                    Chọn Tháng Vận Hành
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenDropdown(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded transition-colors"
                    title="Đóng menu"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <div className="max-h-52 overflow-y-auto scrollbar-thin space-y-0.5 pr-1">
                  <button
                    type="button"
                    onClick={() => handleSelectMonth('all')}
                    className={`w-full flex items-center justify-between px-2 py-1 rounded-md text-[11px] transition-all cursor-pointer text-left ${
                      activeMonthKey === 'all'
                        ? 'bg-orange-500 text-white font-bold shadow-2xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>Tất cả các tháng</span>
                    {activeMonthKey === 'all' && <Check className="w-3 h-3 stroke-[2.5]" />}
                  </button>

                  {availableMonths.map(m => {
                    const isSelected = activeMonthKey === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => handleSelectMonth(m.key)}
                        className={`w-full flex items-center justify-between px-2 py-1 rounded-md text-[11px] transition-all cursor-pointer text-left ${
                          isSelected
                            ? 'bg-orange-500 text-white font-bold shadow-2xs'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span className="font-medium">{m.label}</span>
                        <div className="flex items-center gap-1">
                          <span className={`text-[9.5px] px-1 py-0.1 rounded font-semibold ${
                            isSelected ? 'bg-orange-600 text-white' : 'bg-slate-100 dark:bg-slate-750 text-slate-500 dark:text-slate-400'
                          }`}>
                            {m.dates.length} ngày
                          </span>
                          {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-700">
                  <span className="text-[9.5px] text-slate-400 italic block">* Nhấn bất kỳ nơi nào để tự động ẩn</span>
                </div>
              </div>
            )}
          </div>

          {/* 3. Lọc Tuần Dạng Cuộn */}
          <div className="relative inline-block text-left shrink-0">
            <button
              type="button"
              onClick={() => setOpenDropdown(prev => prev === 'week' ? null : 'week')}
              className={`h-[30px] sm:h-[32px] inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer shadow-2xs whitespace-nowrap ${
                filterWeek !== 'all'
                  ? 'bg-orange-50 dark:bg-orange-950/60 border-orange-500 text-orange-900 dark:text-orange-200 ring-1 ring-orange-500 font-bold'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:bg-white'
              }`}
              title="Nhấn để mở danh sách dạng cuộn và chọn Tuần vận hành"
            >
              <CalendarDays className="w-3 h-3 text-orange-600 shrink-0" />
              <span>
                {filterWeek === 'all' 
                  ? 'Tất cả tuần' 
                  : availableWeeks.find(w => w.key === filterWeek)?.label || filterWeek}
              </span>
              <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 shrink-0 ${openDropdown === 'week' ? 'rotate-180 text-orange-600' : ''}`} />
            </button>

            {/* Popover Dạng Cuộn Chọn Tuần */}
            {openDropdown === 'week' && (
              <div className="absolute left-0 mt-1 w-64 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 z-50 p-2 space-y-1 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-1 px-1 border-b border-slate-100 dark:border-slate-700">
                  <span className="font-bold text-slate-900 dark:text-white text-[11px] uppercase tracking-wide">
                    Chọn Tuần Vận Hành
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenDropdown(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded transition-colors"
                    title="Đóng menu"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <div className="max-h-52 overflow-y-auto scrollbar-thin space-y-0.5 pr-1">
                  <button
                    type="button"
                    onClick={() => handleSelectWeek('all')}
                    className={`w-full flex items-center justify-between px-2 py-1 rounded-md text-[11px] transition-all cursor-pointer text-left ${
                      filterWeek === 'all'
                        ? 'bg-orange-500 text-white font-bold shadow-2xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>Tất cả các tuần</span>
                    {filterWeek === 'all' && <Check className="w-3 h-3 stroke-[2.5]" />}
                  </button>

                  {availableWeeks.map(w => {
                    const isSelected = filterWeek === w.key;
                    return (
                      <button
                        key={w.key}
                        type="button"
                        onClick={() => handleSelectWeek(w.key)}
                        className={`w-full flex items-center justify-between px-2 py-1 rounded-md text-[11px] transition-all cursor-pointer text-left ${
                          isSelected
                            ? 'bg-orange-500 text-white font-bold shadow-2xs'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span className="font-medium">{w.label}</span>
                        <div className="flex items-center gap-1">
                          <span className={`text-[9.5px] px-1 py-0.1 rounded font-semibold ${
                            isSelected ? 'bg-orange-600 text-white' : 'bg-slate-100 dark:bg-slate-750 text-slate-500 dark:text-slate-400'
                          }`}>
                            {w.dates.length} ngày
                          </span>
                          {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-700">
                  <span className="text-[9.5px] text-slate-400 italic block">* Nhấn bất kỳ nơi nào để tự động ẩn</span>
                </div>
              </div>
            )}
          </div>

          {/* 4. Dropdown Dạng Cuộn: Tick Chọn Ngày Vận Hành */}
          <div className="relative inline-block text-left shrink-0">
            <button
              type="button"
              onClick={() => setOpenDropdown(prev => prev === 'date' ? null : 'date')}
              className={`h-[30px] sm:h-[32px] inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer shadow-2xs whitespace-nowrap ${
                filterDates.length > 0
                  ? 'bg-orange-50 dark:bg-orange-950/60 border-orange-500 text-orange-900 dark:text-orange-200 ring-1 ring-orange-500 font-bold'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:bg-white'
              }`}
              title="Nhấn để mở danh sách dạng cuộn và tick chọn ngày"
            >
              <CalendarRange className="w-3 h-3 text-orange-600 shrink-0" />
              <span>
                {filterDates.length === 0
                  ? effectiveDates.length > 0 && effectiveDates.length < allUniqueDatesDesc.length
                    ? `${effectiveDates.length} ngày (${filterMonth !== 'all' ? 'Tháng' : 'Tuần'})`
                    : 'Tất cả ngày'
                  : `Đã tick ${filterDates.length} ngày`}
              </span>
              {filterDates.length > 0 && (
                <span className="px-1.5 py-0.1 rounded-full text-[9px] font-bold bg-orange-600 text-white shrink-0">
                  {filterDates.length}
                </span>
              )}
              <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 shrink-0 ${openDropdown === 'date' ? 'rotate-180 text-orange-600' : ''}`} />
            </button>

            {/* Menu Dạng Cuộn Sổ Xuống Cho Danh Sách Ngày */}
            {openDropdown === 'date' && (
              <div className="absolute right-0 sm:left-0 mt-1 w-[290px] sm:w-[320px] bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 z-50 p-2.5 space-y-2 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-700">
                  <div className="flex items-center gap-1.5">
                    <CalendarRange className="w-3.5 h-3.5 text-orange-600" />
                    <span className="font-bold text-slate-900 dark:text-white text-[11px] uppercase tracking-wide">
                      Tick Chọn Ngày
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">
                      ({filterDates.length === 0 ? 'Tất cả' : `${filterDates.length} ngày`})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenDropdown(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded transition-colors"
                    title="Đóng bảng sổ"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Nút hành động nhanh */}
                <div className="flex items-center justify-between gap-1 text-[10.5px] bg-slate-50 dark:bg-slate-750 p-1 rounded-lg border border-slate-100 dark:border-slate-700">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterDates(allUniqueDatesDesc.slice(0, 7));
                        setFilterMonth('all');
                        setFilterWeek('all');
                        lastPushedDateRef.current = 'all';
                        setSelectedDateGlobal('all');
                      }}
                      className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-orange-700 dark:text-orange-300 font-semibold hover:border-orange-400 transition-colors cursor-pointer text-[10px]"
                      title="Chọn nhanh 7 ngày gần nhất"
                    >
                      7 ngày gần nhất
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterDates([...allUniqueDatesDesc]);
                        setFilterMonth('all');
                        setFilterWeek('all');
                        lastPushedDateRef.current = 'all';
                        setSelectedDateGlobal('all');
                      }}
                      className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-blue-600 dark:text-blue-400 font-semibold hover:border-blue-400 transition-colors cursor-pointer text-[10px]"
                    >
                      Chọn tất cả
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterDates([]);
                      lastPushedDateRef.current = 'all';
                      setSelectedDateGlobal('all');
                    }}
                    className="text-slate-500 hover:text-orange-600 dark:text-slate-400 font-medium underline cursor-pointer text-[10px]"
                  >
                    Mặc định
                  </button>
                </div>

                {/* Danh sách các ô tick ngày */}
                <div className="max-h-52 overflow-y-auto scrollbar-thin space-y-0.5 pr-1">
                  {allUniqueDatesDesc.map((d, idx) => {
                    const isChecked = filterDates.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleToggleDate(d)}
                        className={`w-full flex items-center justify-between px-2 py-1 rounded-md border text-[11px] cursor-pointer select-none transition-all text-left ${
                          isChecked
                            ? 'bg-orange-500 text-white font-bold border-orange-600 shadow-2xs'
                            : 'bg-slate-50 dark:bg-slate-750 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <div className={`w-3 h-3 rounded border flex items-center justify-center shrink-0 ${
                            isChecked
                              ? 'bg-white text-orange-600 border-white'
                              : 'border-slate-300 dark:border-slate-500 bg-white dark:bg-slate-700'
                          }`}>
                            {isChecked && <Check className="w-2 h-2 stroke-[3]" />}
                          </div>
                          <span className="font-mono text-[11px]">{d}</span>
                        </div>
                        {idx === 0 && (
                          <span className={`text-[9px] font-bold px-1 py-0.1 rounded ${
                            isChecked ? 'bg-orange-600 text-white' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          }`}>
                            Gần nhất
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Footer đóng nhanh */}
                <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-700 text-[10px] text-slate-400">
                  <span className="italic">* Nhấn bất kỳ nơi nào để tự động ẩn</span>
                  <button
                    type="button"
                    onClick={() => setOpenDropdown(null)}
                    className="px-2 py-0.5 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-bold text-[11px] shadow-2xs cursor-pointer transition-colors"
                  >
                    Áp dụng
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 5. Lọc Loại Hàng / Ca */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-slate-400 text-[10.5px] font-bold hidden md:inline">Ca:</span>
            <select
              value={filterLoaiHang}
              onChange={e => setFilterLoaiHang(e.target.value)}
              className="h-[30px] sm:h-[32px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] rounded-lg px-2 py-0.5 font-semibold focus:ring-1 focus:ring-orange-500 focus:outline-none cursor-pointer shadow-2xs"
              title="Lọc loại hàng / ca"
            >
              <option value="all">Tất cả loại hàng</option>
              {loaiHangOptions.map(lh => (
                <option key={lh} value={lh}>
                  {lh}
                </option>
              ))}
            </select>
          </div>

          {/* 6. Nút Xóa Lọc Nhanh */}
          {isFilterActive && (
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="h-[30px] sm:h-[32px] inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 rounded-lg transition-colors border border-rose-200 dark:border-rose-900 cursor-pointer shadow-2xs shrink-0 whitespace-nowrap"
              title="Xóa tất cả các bộ lọc đang chọn"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Xóa lọc</span>
            </button>
          )}
        </div>
      </div>

    
  {/* =========================================================================
      EXECUTIVE OPERATIONAL SCOPE BANNER: TỔNG ĐƠN DUY NHẤT VS TỔNG LƯỢT NGHIỆP VỤ
      NGUYÊN TẮC: ĐÚNG NGUỒN -> ĐÚNG ĐỊNH NGHĨA -> ĐÚNG CÔNG THỨC -> ĐÚNG HIỂN THỊ
      ========================================================================= */}
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
    {/* KHỐI A: TỔNG ĐƠN DUY NHẤT (UNIQUE ORDERS) */}
    <div 
      onClick={handleDrillDownUniqueBacklog}
      className="bg-gradient-to-br from-slate-900 to-slate-950 text-white p-4 rounded-xl border border-slate-800 shadow-md relative overflow-hidden group cursor-pointer hover:border-orange-500/80 transition-all"
      title="Nhấn để mở drill-down danh sách đơn hàng duy nhất đang tồn kho"
    >
      <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-orange-600/10 rounded-full blur-2xl pointer-events-none" />
      
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center shrink-0 border border-orange-500/30">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                A. TỔNG ĐƠN DUY NHẤT
              </h2>
              <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-emerald-950 text-emerald-300 border border-emerald-800/80">
                VERIFIED (Backlog)
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Mỗi mã đơn GHN được đếm 1 lần duy nhất trong tập dữ liệu
            </p>
          </div>
        </div>
        <span className="text-[10.5px] font-bold text-orange-400 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
          Drill-down <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-300">Tồn GLT (Snapshot hiện hành)</span>
            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-950/90 text-indigo-300 border border-indigo-800/70">
              Tồn LC riêng: {safeFormatNumber(executiveScope.uniqueOrders.lcTotal)} đơn (Giao {safeFormatNumber(executiveScope.uniqueOrders.lcBreakdown.lcGiao)} • Trả {safeFormatNumber(executiveScope.uniqueOrders.lcBreakdown.lcTra)})
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white tracking-tight mt-0.5 text-center sm:text-left">
            {safeFormatNumber(executiveScope.uniqueOrders.gltTotal)}{' '}
            <span className="text-xs font-semibold text-slate-400">đơn GLT duy nhất</span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center bg-slate-850/80 p-2 rounded-lg border border-slate-800">
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800">
            <div className="text-[9px] text-orange-400 font-bold">Giao</div>
            <div className="text-xs font-black text-orange-300 mt-0.5">
              {safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.giao)}
            </div>
          </div>
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800" title={`Đã trễ: ${safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.uuTienDaTre)} | Trong ngày: ${safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.uuTienTrongNgay)}`}>
            <div className="text-[9px] text-rose-400 font-bold">ƯT / Trễ</div>
            <div className="text-xs font-black text-rose-300 mt-0.5">
              {safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.uuTienTre)}
            </div>
            <div className="text-[8px] text-slate-400 leading-tight">
              {safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.uuTienDaTre)}+{safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.uuTienTrongNgay)}
            </div>
          </div>
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800">
            <div className="text-[9px] text-emerald-400 font-bold">Lấy</div>
            <div className="text-xs font-black text-emerald-300 mt-0.5">
              {safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.lay)}
            </div>
          </div>
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800">
            <div className="text-[9px] text-blue-400 font-bold">Trả</div>
            <div className="text-xs font-black text-blue-300 mt-0.5">
              {safeFormatNumber(executiveScope.uniqueOrders.gltBreakdown.tra)}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-400">
        <span className="flex items-center gap-1 text-slate-400">
          <Info className="w-3 h-3 text-slate-500 shrink-0" />
          <span>Đơn hoàn tất lịch sử:</span>
        </span>
        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-950/70 text-amber-300 border border-amber-800/60" title="Các sheet GTC là bảng tổng hợp số lượt, không có mã đơn chi tiết để khử trùng">
          Chưa đủ điều kiện (Dữ liệu GTC tổng hợp)
        </span>
      </div>
    </div>

    {/* KHỐI B: TỔNG LƯỢT NGHIỆP VỤ (TOTAL OPERATIONAL EVENTS) */}
    <div 
      onClick={handleDrillDownVolume}
      className="bg-gradient-to-br from-slate-900 to-slate-950 text-white p-4 rounded-xl border border-slate-800 shadow-md relative overflow-hidden group cursor-pointer hover:border-emerald-500/80 transition-all"
      title="Nhấn để xem chi tiết sản lượng lượt nghiệp vụ"
    >
      <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-emerald-600/10 rounded-full blur-2xl pointer-events-none" />

      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                B. TỔNG LƯỢT NGHIỆP VỤ
              </h2>
              <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-emerald-950 text-emerald-300 border border-emerald-800/80">
                VERIFIED (Events)
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Tổng lượt tác nghiệp hợp lệ (Lấy + Giao + Trả) theo phạm vi lọc
            </p>
          </div>
        </div>
        <span className="text-[10.5px] font-bold text-emerald-400 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
          Chi tiết <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
        <div>
          <div className="text-[11px] font-semibold text-slate-400">Tổng Lượt Tác Nghiệp (Lấy - Giao - Trả)</div>
          <div className="text-2xl sm:text-3xl font-black text-white tracking-tight mt-0.5 text-center sm:text-left">
            {safeFormatNumber(executiveScope.operationalEvents.totalEvents)}{' '}
            <span className="text-xs font-semibold text-slate-400">lượt</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center bg-slate-850/80 p-2 rounded-lg border border-slate-800">
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800">
            <div className="text-[9px] text-emerald-400 font-bold">Lượt Lấy</div>
            <div className="text-xs font-black text-emerald-300 mt-0.5">
              {safeFormatNumber(executiveScope.operationalEvents.pickupEvents.assigned)}
            </div>
          </div>
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800">
            <div className="text-[9px] text-orange-400 font-bold">Lượt Giao</div>
            <div className="text-xs font-black text-orange-300 mt-0.5">
              {safeFormatNumber(executiveScope.operationalEvents.deliveryEvents.volume)}
            </div>
          </div>
          <div className="p-1 rounded bg-slate-900/60 border border-slate-800">
            <div className="text-[9px] text-blue-400 font-bold">Lượt Trả</div>
            <div className="text-xs font-black text-blue-300 mt-0.5">
              {safeFormatNumber(executiveScope.operationalEvents.returnEvents.transferVolume)}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-400">
        <span className="flex items-center gap-1 text-slate-400">
          <Info className="w-3 h-3 text-emerald-500 shrink-0" />
          <span>Nguồn: GTC Bưu cục &amp; Hoa hồng ngày</span>
        </span>
        <span className="text-slate-300 font-medium">
          Phân định độc lập với Đơn duy nhất
        </span>
      </div>
    </div>
  </div>

  {/* =========================================================================
      OPERATION VIEW MODE SWITCHER (CHẾ ĐỘ XEM NGHIỆP VỤ ĐIỀU HÀNH KHU VỰC)
      ========================================================================= */}
  <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-850 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
    <div className="flex items-center gap-2">
      <Layers className="w-4 h-4 text-orange-600" />
      <span className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-200 tracking-wide">
        Phân Hệ Nghiệp Vụ Điều Hành:
      </span>
    </div>

    <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
      <button
        type="button"
        onClick={() => setOperationView('ALL')}
        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
          operationView === 'ALL'
            ? 'bg-slate-900 text-white shadow-2xs dark:bg-white dark:text-slate-900'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
        }`}
      >
        <span>TỔNG QUAN (3 NGHIỆP VỤ)</span>
      </button>

      <button
        type="button"
        onClick={() => setOperationView('PICKUP')}
        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
          operationView === 'PICKUP'
            ? 'bg-emerald-600 text-white shadow-2xs'
            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800/60'
        }`}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
        <span>PICKUP – LẤY HÀNG</span>
      </button>

      <button
        type="button"
        onClick={() => setOperationView('DELIVERY')}
        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
          operationView === 'DELIVERY'
            ? 'bg-orange-600 text-white shadow-2xs'
            : 'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 border border-orange-200 dark:border-orange-800/60'
        }`}
      >
        <span className="w-2 h-2 rounded-full bg-orange-400 inline-block" />
        <span>DELIVERY – GIAO HÀNG</span>
      </button>

      <button
        type="button"
        onClick={() => setOperationView('RETURN')}
        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
          operationView === 'RETURN'
            ? 'bg-blue-600 text-white shadow-2xs'
            : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 border border-blue-200 dark:border-blue-800/60'
        }`}
      >
        <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />
        <span>RETURN – TRẢ HÀNG</span>
      </button>
    </div>
  </div>

  {/* =========================================================================
      CHẾ ĐỘ XEM CHUYÊN BIỆT: PICKUP (LẤY HÀNG)
      ========================================================================= */}
  {operationView === 'PICKUP' && (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Pickup KPI 1: Số đơn gán lấy */}
        <div 
          onClick={handleDrillDownPickupAssigned}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm text-center cursor-pointer hover:border-emerald-500 hover:shadow-md transition-all group"
          title="Nhấn để mở drill-down danh sách đơn gán lấy theo bưu tá"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Lượt Đơn Gán Lấy</span>
            <Truck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 text-center">
            {safeFormatNumber(executiveScope.operationalEvents.pickupEvents.assigned)}
          </div>
          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 text-center font-bold">
            Hoa hồng ngày (Gán lấy)
          </div>
        </div>

        {/* Pickup KPI 2: Đơn lấy tính lương */}
        <div 
          onClick={handleDrillDownPickupAssigned}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm text-center cursor-pointer hover:border-emerald-500 hover:shadow-md transition-all group"
          title="Nhấn để mở drill-down đơn lấy thành công tính lương"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Lấy Thành Công</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 text-center">
            {safeFormatNumber(executiveScope.operationalEvents.pickupEvents.completed)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            Đơn lấy tính lương
          </div>
        </div>

        {/* Pickup KPI 3: Tỷ lệ lấy thành công (%LTC) */}
        <div 
          onClick={handleDrillDownPickupAssigned}
          className="bg-emerald-600 text-white p-3.5 rounded-xl shadow-sm text-center border border-emerald-500 cursor-pointer hover:bg-emerald-700 hover:shadow-md transition-all group"
          title="Tỷ lệ Lấy Thành Công (%LTC) = SUM(Lấy TC) / SUM(Gán Lấy)"
        >
          <div className="flex items-center justify-between text-emerald-100 text-xs font-bold">
            <span>%LTC BƯU TÁ</span>
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl font-black mt-1 text-center">
            {safeFormatPercent(executiveScope.operationalEvents.pickupEvents.rate, 1)}
          </div>
          <div className="text-[10px] text-emerald-100 mt-0.5 text-center font-medium">
            SUM(Lấy TC) / SUM(Gán Lấy)
          </div>
        </div>

        {/* Pickup KPI 4: Tồn đọng lấy hàng */}
        <div 
          onClick={handleDrillDownPickupBacklog}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm text-center cursor-pointer hover:border-emerald-500 hover:shadow-md transition-all group"
          title="Nhấn để mở drill-down danh sách 2.040 đơn tồn lấy"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn Đọng Lấy (GLT)</span>
            <AlertTriangle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-700 dark:text-emerald-400 mt-1 text-center">
            {safeFormatNumber(executiveScope.uniqueOrders.pickupBacklog)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            Mã đơn tồn lấy GLT
          </div>
        </div>
      </div>

      {/* Thông tin xác minh nguồn Lấy hàng */}
      <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
        <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">ĐẶC TẢ DỮ LIỆU NGHIỆP VỤ LẤY HÀNG (PICKUP):</span> Bảng tính hiện tại ghi nhận dữ liệu lấy hàng tại sheet <code className="font-mono font-bold bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-emerald-300">Hoa hồng ngày</code> (Lượt gán lấy, Lấy tính lương theo bưu tá) và sheet <code className="font-mono font-bold bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-emerald-300">Tồn đọng GLT</code> (2.040 mã đơn tồn lấy). Hệ thống tuyệt đối không sử dụng dữ liệu Giao để thay thế cho dữ liệu Lấy.
        </div>
      </div>
    </div>
  )}

  {/* =========================================================================
      CHẾ ĐỘ XEM CHUYÊN BIỆT: RETURN (TRẢ HÀNG)
      ========================================================================= */}
  {operationView === 'RETURN' && (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Return KPI 1: % Chuyển trả bình quân */}
        <div 
          onClick={handleDrillDownVolume}
          className="bg-blue-600 text-white p-3.5 rounded-xl shadow-sm text-center border border-blue-500 cursor-pointer hover:bg-blue-700 hover:shadow-md transition-all group"
          title="Tỷ lệ % chuyển trả bình quân từ GTC Bưu cục"
        >
          <div className="flex items-center justify-between text-blue-100 text-xs font-bold">
            <span>% CHUYỂN TRẢ BÌNH QUÂN</span>
            <CornerDownLeft className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl font-black mt-1 text-center">
            {safeFormatPercent(kpis.returnRateTotal, 2)}
          </div>
          <div className="text-[10px] text-blue-100 mt-0.5 text-center font-medium">
            Trích xuất GTC Bưu cục
          </div>
        </div>

        {/* Return KPI 2: Lượt chuyển trả ước tính */}
        <div 
          onClick={handleDrillDownVolume}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm text-center cursor-pointer hover:border-blue-500 hover:shadow-md transition-all group"
          title="Số lượng đơn giao chuyển trả"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>SLĐ Chuyển Trả Phát Sinh</span>
            <ArrowLeftRight className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 text-center">
            {safeFormatNumber(executiveScope.operationalEvents.returnEvents.transferVolume)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            Chuyển hoàn từ giao
          </div>
        </div>

        {/* Return KPI 3: Tồn trả GLT */}
        <div 
          onClick={handleDrillDownReturnBacklog}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm text-center cursor-pointer hover:border-blue-500 hover:shadow-md transition-all group"
          title="Nhấn để mở drill-down danh sách 266 đơn tồn trả GLT"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn Trả Kho GLT</span>
            <Package className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-black text-blue-600 dark:text-blue-400 mt-1 text-center">
            {safeFormatNumber(filteredGlt.filter(r => r.loaiDon === 'Trả').length)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            Mã đơn tồn trả GLT (266 đơn)
          </div>
        </div>

        {/* Return KPI 4: Tồn luân chuyển trả LC */}
        <div 
          onClick={handleDrillDownReturnBacklog}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm text-center cursor-pointer hover:border-blue-500 hover:shadow-md transition-all group"
          title="Nhấn để mở drill-down 55 đơn tồn luân chuyển trả LC"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn Luân Chuyển Trả</span>
            <Clock className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1 text-center">
            {safeFormatNumber(filteredLc.filter(r => r.loaiDon && r.loaiDon.toLowerCase().includes('trả')).length)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            Mã đơn LC Trả (55 đơn)
          </div>
        </div>
      </div>

      {/* Thông tin xác minh nguồn Trả hàng */}
      <div className="bg-blue-50 dark:bg-blue-950/30 p-3 rounded-xl border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">ĐẶC TẢ DỮ LIỆU NGHIỆP VỤ TRẢ HÀNG (RETURN):</span> Sheet <code className="font-mono font-bold bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-blue-300">Tỷ lệ trả hàng</code> trên Google Sheets hiện chỉ có dòng tiêu đề (0 dòng dữ liệu). Hệ thống khai thác chính xác trường <code className="font-mono font-bold bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-blue-300">% Chuyển trả</code> từ GTC Bưu cục và 321 mã đơn tồn trả từ Tồn đọng GLT &amp; LC. Hệ thống tuân thủ nguyên tắc: Không tự suy đoán đơn giao thất bại là đơn trả hoàn tất.
        </div>
      </div>
    </div>
  )}

  {/* 12 Executive KPI Cards Grid (Hiển thị khi ở chế độ TỔNG QUAN hoặc DELIVERY) */}
  {(operationView === 'ALL' || operationView === 'DELIVERY') && (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* KPI 1: Tổng Volume */}
        <div 
          onClick={handleDrillDownVolume}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center cursor-pointer hover:border-orange-500 hover:shadow-md transition-all group relative"
          title="Nhấn để mở drill-down chi tiết sản lượng Volume"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tổng Volume</span>
            <Package className="w-4 h-4 text-orange-600" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 text-center">
            {kpis.totalVolume.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Đơn nhập vận hành</div>
        </div>

        {/* KPI 2: Tổng SLĐ GTC */}
        <div 
          onClick={handleDrillDownGtc}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center cursor-pointer hover:border-emerald-500 hover:shadow-md transition-all group relative"
          title="Nhấn để mở drill-down chi tiết Giao Thành Công"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tổng SLĐ GTC</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 text-center">
            {kpis.totalSldGTC.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Giao thành công</div>
        </div>

        {/* KPI 3: %GTC tổng (CHÍNH THỨC) */}
        <div 
          onClick={handleDrillDownGtc}
          className="bg-orange-600 text-white p-3.5 rounded-xl shadow-sm text-center border border-orange-500 cursor-pointer hover:bg-orange-700 hover:shadow-md transition-all group relative"
          title="Nhấn để xem công thức chuẩn %GTC = SUM(GTC)/SUM(Vol)"
        >
          <div className="flex items-center justify-between text-orange-100 text-xs font-bold">
            <span>%GTC TỔNG</span>
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl font-black mt-1 text-center">
            {kpis.gtcRateTotal.toFixed(2)}%
          </div>
          <div className="text-[10px] text-orange-100 mt-0.5 font-medium text-center">
            SUM(GTC) / SUM(Vol)
          </div>
        </div>

        {/* KPI 4: Tổng SLĐ Gán */}
        <div 
          onClick={handleDrillDownVolume}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center cursor-pointer hover:border-blue-500 hover:shadow-md transition-all group relative"
          title="Nhấn để mở drill-down đơn đã gán"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tổng SLĐ Gán</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 text-center">
            {kpis.totalSldGan.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Đơn đã chia bưu tá</div>
        </div>

        {/* KPI 5: Tỷ lệ Gán */}
        <div className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tỷ Lệ Gán</span>
            <ArrowUpRight className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-black text-blue-600 dark:text-blue-400 mt-1 text-center">
            {kpis.assignedRateTotal.toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Tỷ lệ phân bổ ca</div>
        </div>

        {/* KPI 6: Tỷ lệ chuyển trả */}
        <div className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>% Chuyển Trả</span>
            <ArrowDownRight className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1 text-center">
            {kpis.returnRateTotal.toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Trích xuất GTC BC</div>
        </div>

        {/* KPI 7: Tồn giao trong ca (Volume - SLĐ GTC) */}
        <div 
          onClick={handleDrillDownVolume}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 shadow-sm text-center cursor-pointer hover:border-amber-500 hover:shadow-md transition-all group relative"
          title="Tồn giao trong ca = Volume - SLĐ GTC (Chỉ số hiệu suất xử lý theo ca/ngày, không phải tồn kho Snapshot GLT)"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn Giao Trong Ca</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1 text-center">
            {kpis.tonGiaoTrongCa.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            {kpis.hasGtcExceedsVolumeAnomaly
              ? `⚠️ Cảnh báo: ${kpis.gtcAnomalyRowCount} dòng GTC > Vol`
              : 'Volume - SLĐ GTC (Theo kỳ)'}
          </div>
        </div>

        {/* KPI 8: Tồn GLT (Snapshot hiện hành) */}
        <div 
          onClick={handleDrillDownGltBacklog}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 shadow-sm text-center cursor-pointer hover:border-rose-500 hover:shadow-md transition-all group relative"
          title={`Snapshot hiện hành Tồn GLT: Giao ${kpis.gltBreakdown.giao.toLocaleString('vi-VN')} | Ưu tiên/Trễ ${kpis.gltBreakdown.uuTienTre.toLocaleString('vi-VN')} (Trễ ${kpis.gltBreakdown.uuTienDaTre} + Trong ngày ${kpis.gltBreakdown.uuTienTrongNgay}) | Lấy ${kpis.gltBreakdown.lay.toLocaleString('vi-VN')} | Trả ${kpis.gltBreakdown.tra.toLocaleString('vi-VN')}`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn GLT (Snapshot)</span>
            <Package className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1 text-center">
            {kpis.totalGltBacklog.toLocaleString('vi-VN')}
          </div>
          <div className="text-[9.5px] text-slate-400 mt-0.5 text-center truncate">
            G:{kpis.gltBreakdown.giao.toLocaleString('vi-VN')} • ƯT:{kpis.gltBreakdown.uuTienTre.toLocaleString('vi-VN')} • L:{kpis.gltBreakdown.lay.toLocaleString('vi-VN')} • T:{kpis.gltBreakdown.tra.toLocaleString('vi-VN')}
          </div>
        </div>

        {/* KPI 9: Tồn LC (Snapshot hiện hành) */}
        <div 
          onClick={handleDrillDownLcBacklog}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center cursor-pointer hover:border-indigo-500 hover:shadow-md transition-all group relative"
          title={`Snapshot hiện hành Tồn LC: Luân chuyển giao ${kpis.lcBreakdown.lcGiao.toLocaleString('vi-VN')} | Luân chuyển trả ${kpis.lcBreakdown.lcTra.toLocaleString('vi-VN')}`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn LC (Snapshot)</span>
            <Clock className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 text-center">
            {kpis.totalLcBacklog.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            LC Giao: {kpis.lcBreakdown.lcGiao.toLocaleString('vi-VN')} • Trả: {kpis.lcBreakdown.lcTra.toLocaleString('vi-VN')}
          </div>
        </div>

        {/* KPI 10: Tồn quá hạn khẩn cấp */}
        <div 
          onClick={handleDrillDownOverdue}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-red-300 dark:border-red-800 shadow-sm text-center cursor-pointer hover:border-red-600 hover:shadow-md transition-all group relative"
          title="Nhấn để mở drill-down đơn quá hạn ≥120h"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tồn &gt; 120h</span>
            <ShieldAlert className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-xl font-black text-red-600 dark:text-red-400 mt-1 text-center">
            {kpis.urgentOverdueOrders.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Quá hạn khẩn cấp</div>
        </div>

        {/* KPI 11: Tổng Hoa hồng */}
        <div 
          onClick={handleDrillDownSalary}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center cursor-pointer hover:border-emerald-500 hover:shadow-md transition-all group relative"
          title="Nhấn để mở drill-down quỹ lương hoa hồng"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Tổng Hoa Hồng</span>
            <Coins className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 text-center">
            {(kpis.totalSalary / 1e9).toFixed(2)} tỷ
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">Tháng 10/2026</div>
        </div>

        {/* KPI 12: Tổng Bưu tá */}
        <div 
          onClick={handleDrillDownEmployees}
          className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center cursor-pointer hover:border-purple-500 hover:shadow-md transition-all group relative"
          title="Nhấn để mở drill-down danh sách bưu tá"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Nhân Viên</span>
            <Users className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 text-center">
            {kpis.activeEmployeesCount} bưu tá
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 text-center">
            {filterBuuCuc === 'all' ? '7 Bưu cục hoạt động' : filterBuuCuc}
          </div>
        </div>
      </div>
  )}


    
  {/* =========================================================================
          CẢNH BÁO VẬN HÀNH TRỌNG YẾU DÀNH CHO AREA MANAGER (ĐỐI SOÁT ĐỘNG THEO BỘ LỌC)
          LOGICS CHUYÊN SÂU DATA ANALYST: TỔNG HỢP GTC, TỒN KHO, SLA >120H & NHÂN SỰ
          ========================================================================= */}
      <div className="bg-gradient-to-r from-red-500/10 via-orange-500/10 to-amber-500/10 dark:from-red-950/30 dark:via-orange-950/20 dark:to-amber-950/20 border-l-4 border-red-500 p-3.5 sm:p-4 rounded-xl shadow-sm space-y-3">
        {/* Header & Quick Status Strip */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2.5 border-b border-red-200/70 dark:border-red-900/40">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-red-600 flex-shrink-0 animate-pulse" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-red-600 dark:text-red-400 uppercase tracking-wide text-xs sm:text-sm">
                Cảnh Báo Vận Hành Trọng Yếu Dành Cho Area Manager
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-600 text-white rounded uppercase shadow-2xs">
                Ưu tiên xử lý
              </span>
            </div>
          </div>

          {/* Phạm vi lọc & Đánh giá nhanh */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Phạm vi: <strong className="text-slate-900 dark:text-white font-bold">{executiveOperationalAlerts.scopeTitle}</strong>
            </span>
            <span className={`px-2 py-0.5 text-[11px] font-extrabold rounded-md border shadow-2xs ${executiveOperationalAlerts.statusColor}`}>
              {executiveOperationalAlerts.statusBadge}
            </span>
          </div>
        </div>

        {/* Thanh KPI tóm lược vận hành đối soát */}
        <div className="text-[11.5px] text-slate-700 dark:text-slate-300 bg-white/70 dark:bg-slate-850/70 px-3 py-1.5 rounded-lg border border-red-100 dark:border-red-900/30">
          {executiveOperationalAlerts.summaryPill}
        </div>

        {/* 3 Thẻ Cảnh Báo Đối Soát Dữ Liệu Chuyên Sâu */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {executiveOperationalAlerts.cards.map((card, idx) => (
            <div 
              key={idx}
              className="p-3 rounded-lg bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700/90 shadow-2xs flex flex-col justify-between space-y-2 hover:shadow-md transition-all"
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-700/60">
                  <div className="font-bold text-xs text-slate-900 dark:text-white line-clamp-1" title={card.title}>
                    {card.title}
                  </div>
                  <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded shrink-0 shadow-2xs ${card.badgeColor}`}>
                    {card.badge}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                  {card.content}
                </div>
              </div>

              {/* Dòng Chỉ Đạo Tác Chiến Dành Riêng Cho AM */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-700/80 text-[10.5px] font-medium text-amber-900 dark:text-amber-200 bg-amber-50/80 dark:bg-amber-950/40 p-2 rounded-md flex items-start gap-1.5">
                <Target className="w-3.5 h-3.5 text-orange-600 shrink-0 mt-0.5" />
                <span className="leading-tight">{card.directive}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

    
  {/* Post Office Master Ranking & Inline Expansion Section */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-750">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Bảng Tổng Hợp Vận Hành 7 Bưu Cục (Nhấn Để Mở Rộng Chi Tiết)
            </h3>
            <p className="text-[11px] text-slate-400">
              Cung cấp khả năng drill-down trực tiếp xuống danh sách nhân viên, cơ cấu ca hàng và đơn tồn
            </p>
          </div>
          <StaffStatusFilterSelect value={staffStatusFilter} onChange={setStaffStatusFilter} compact />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-750 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 font-bold">
                <th className="px-3 py-2.5">Bưu Cục</th>
                <th className="px-3 py-2.5 text-center">Volume</th>
                <th className="px-3 py-2.5 text-center">SLĐ Gán</th>
                <th className="px-2.5 py-2.5 text-center">% Gán</th>
                <th className="px-3 py-2.5 text-center">SLĐ GTC</th>
                <th className="px-3 py-2.5 text-center">% GTC (Chuẩn)</th>
                <th className="px-3 py-2.5 text-center">Tồn GLT</th>
                <th className="px-2.5 py-2.5 text-center">Tồn LC</th>
                <th className="px-3 py-2.5 text-center">Tổng Lương (VNĐ)</th>
                <th className="px-3 py-2.5 text-center">Trạng Thái</th>
                <th className="px-3 py-2.5 text-center">Hành Động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
              {poSummaries.map((po) => {
                const isSelected = selectedBuuCuc === po.buuCuc;
                return (
                  <React.Fragment key={po.buuCuc}>
                    <tr 
                      className={`hover:bg-orange-50/40 dark:hover:bg-slate-750 cursor-pointer transition-colors ${
                        isSelected ? 'bg-orange-50 dark:bg-slate-750 font-semibold' : ''
                      }`}
                      onClick={() => setSelectedBuuCuc(isSelected ? null : po.buuCuc)}
                    >
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-orange-600" />
                        <span>{po.buuCuc}</span>
                      </td>
                      <td className="px-3 py-2.5 text-center font-medium">{safeFormatNumber(po.volume)}</td>
                      <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">{safeFormatNumber(po.sldGan)}</td>
                      <td className="px-2.5 py-2.5 text-center font-medium text-blue-600">{safeFormatPercent(po.assignedRate, 1)}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{safeFormatNumber(po.sldGTC)}</td>
                      <td className="px-3 py-2.5 text-center font-black text-slate-900 dark:text-white">
                        <span className={`px-2 py-0.5 rounded-full inline-flex items-center justify-center ${
                          (po.gtcRate || 0) < 62 ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' :
                          (po.gtcRate || 0) < 67 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' :
                          'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}>
                          {safeFormatPercent(po.gtcRate, 2)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-rose-600">{safeFormatNumber(po.gltBacklog)}</td>
                      <td className="px-2.5 py-2.5 text-center font-bold text-blue-600">{safeFormatNumber(po.lcBacklog)}</td>
                      <td className="px-3 py-2.5 text-center font-medium text-emerald-600">{safeFormatNumber(po.totalSalary)}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          po.status === 'Critical' ? 'bg-red-500 text-white' :
                          po.status === 'Warning' ? 'bg-amber-500 text-white' :
                          po.status === 'Excellent' ? 'bg-emerald-500 text-white' :
                          'bg-blue-500 text-white'
                        }`}>
                          {po.status === 'Critical' ? 'Báo động' : po.status === 'Warning' ? 'Cần chú ý' : 'Tốt'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDrillDownPostOffice(po.buuCuc);
                            }}
                            className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-orange-400 border border-slate-700 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            title={`Mở bảng drill-down dữ liệu chi tiết của ${po.buuCuc}`}
                          >
                            <Database className="w-3 h-3 text-orange-400" />
                            <span>Drill-down</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedBuuCuc(isSelected ? null : po.buuCuc);
                            }}
                            className="px-2 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            {isSelected ? 'Thu gọn' : 'Mở rộng'}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Inline Expanded Details for Post Office */}
                    {isSelected && (
                      <tr className="bg-slate-50 dark:bg-slate-850">
                        <td colSpan={11} className="p-4 border-y border-orange-200 dark:border-slate-700">
                          <div className="space-y-4">
                            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                              <h4 className="text-xs font-bold text-orange-600 uppercase flex items-center gap-2">
                                <span>Chi tiết vận hành nội bộ: {po.buuCuc}</span>
                              </h4>
                              <button
                                onClick={() => setSelectedBuuCuc(null)}
                                className="text-xs text-slate-400 hover:text-slate-600"
                              >
                                ✕ Đóng chi tiết
                              </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                              {/* Ca Hàng Breakdown */}
                              <div className="p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                                <h5 className="font-bold text-slate-800 dark:text-slate-100 mb-2">Cơ cấu ca hàng</h5>
                                {['Hàng Mới Ca 1', 'Hàng Mới Ca 2', 'Hàng Tồn'].map(cat => {
                                  const rows = filteredGtcBc.filter(r => r.buuCuc === po.buuCuc && r.loaiHang === cat);
                                  const vol = rows.reduce((acc, r) => acc + r.volume, 0);
                                  const gtc = rows.reduce((acc, r) => acc + r.sldGTC, 0);
                                  const rate = vol > 0 ? (gtc / vol * 100).toFixed(1) : '0';
                                  return (
                                    <div key={cat} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-700 last:border-0">
                                      <span className="text-slate-600 dark:text-slate-400">{cat}:</span>
                                      <span className="font-bold">{vol.toLocaleString('vi-VN')} đơn (GTC: {rate}%)</span>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Top Nhân Viên Của Bưu Cục */}
                              <div className="p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                                <h5 className="font-bold text-slate-800 dark:text-slate-100 mb-2">Nhân viên bưu cục ({empSummaries.filter(e => e.buuCuc === po.buuCuc).length} NV)</h5>
                                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                                  {empSummaries.filter(e => e.buuCuc === po.buuCuc).slice(0, 5).map(e => (
                                    <div key={e.maNV} className="flex justify-between text-[11px]">
                                      <span className="truncate">{e.tenNV}:</span>
                                      <span className="font-bold text-emerald-600">{e.tongDonGTC} đơn ({e.gtcRate.toFixed(1)}%)</span>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Tồn đọng & Hành động */}
                              <div className="p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                                <h5 className="font-bold text-slate-800 dark:text-slate-100 mb-2">Hành động điều hành đề xuất</h5>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-2">
                                  Hiện có {po.gltBacklog} đơn GLT và {po.lcBacklog} đơn LC đang tồn tại bưu cục này.
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    onClick={() => navigateToTab('bao_cao_gtc_bc', { buuCuc: po.buuCuc, date: filterDates.length === 1 ? filterDates[0] : 'all' })}
                                    className="px-2.5 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                                  >
                                    <FileSpreadsheet className="w-3 h-3" />
                                    <span>Báo Cáo Ngày</span>
                                  </button>
                                  <button
                                    onClick={() => navigateToTab('gtc_nhan_vien', { buuCuc: po.buuCuc, date: filterDates.length === 1 ? filterDates[0] : 'all' })}
                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                                  >
                                    <Users className="w-3 h-3" />
                                    <span>Bưu tá</span>
                                  </button>
                                  <button
                                    onClick={() => navigateToTab('ton_dong_glt', { buuCuc: po.buuCuc, date: filterDates.length === 1 ? filterDates[0] : 'all' })}
                                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                                  >
                                    <Package className="w-3 h-3" />
                                    <span>Tồn GLT</span>
                                  </button>
                                  <button
                                    onClick={() => navigateToTab('nhan_su', { buuCuc: po.buuCuc, date: filterDates.length === 1 ? filterDates[0] : 'all' })}
                                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                                  >
                                    <span>Nhân sự</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

    
  {/* =========================================================================
          KHU VỰC: CHỈ SỐ & BIỂU ĐỒ HỖN HỢP VẬN HÀNH HÀNG MỚI CA 2 (CỘT + ĐƯỜNG)
          ========================================================================= */}
      <div className="bg-white dark:bg-slate-800 p-4 md:p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-700">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-pulse"></span>
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Chỉ Số & Biểu Đồ Diễn Biến Vận Hành Hàng Mới Ca 2
              </h3>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Ca Chiều / Tối
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              So sánh Volume nhập sàn, tiến độ gán ra tuyến, mức độ chênh lệch chưa gán và tỷ lệ giao thành công theo ngày (Gần nhất &rarr; Xa nhất)
            </p>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/80 rounded-lg text-amber-800 dark:text-amber-200 text-xs font-semibold self-start sm:self-auto shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
            <span>Mục tiêu vận hành ca: <strong>Độ phủ NV giao Ca 2 ≥ 70% • Tỷ lệ gán ≥ 50% Vol</strong></span>
          </div>
        </div>

        {/* 4 Cards Chỉ số Ca 2 (Căn giữa số liệu & Trực quan theo đúng thiết kế) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1: Volume nhập Ca 2 */}
          <div className="bg-slate-50/60 dark:bg-slate-750/60 p-4 rounded-xl border border-indigo-100 dark:border-slate-700 relative overflow-hidden text-center">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 text-xs font-bold uppercase tracking-wider mb-1">
              <span>VOLUME NHẬP CA 2</span>
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600"></span>
            </div>
            <div className="text-2xl font-black text-indigo-700 dark:text-indigo-400 my-1 text-center">
              {ca2SummaryTotals.totalVolume.toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] text-slate-400 text-center">
              Tổng sản lượng ca chiều/tối
            </div>
          </div>

          {/* Card 2: SLĐ đã gán */}
          <div className="bg-slate-50/60 dark:bg-slate-750/60 p-4 rounded-xl border border-orange-100 dark:border-slate-700 relative overflow-hidden text-center">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 text-xs font-bold uppercase tracking-wider mb-1">
              <span>SLĐ ĐÃ GÁN RA TUYẾN</span>
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500"></span>
            </div>
            <div className="text-2xl font-black text-orange-600 dark:text-orange-400 my-1 text-center">
              {ca2SummaryTotals.totalSldGan.toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
              Tỷ lệ gán: <strong className={ca2SummaryTotals.rateGan >= 50 ? 'text-emerald-600 font-bold' : 'text-orange-600 font-bold'}>{ca2SummaryTotals.rateGan.toFixed(1)}%</strong> Volume
            </div>
          </div>

          {/* Card 3: Chênh lệch (Chưa gán) */}
          <div className="bg-rose-50/40 dark:bg-rose-950/20 p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 relative overflow-hidden text-center">
            <div className="flex items-center justify-between text-rose-700 dark:text-rose-300 text-xs font-bold uppercase tracking-wider mb-1">
              <span>CHÊNH LỆCH (CHƯA GÁN)</span>
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
            </div>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400 my-1 text-center">
              {ca2SummaryTotals.totalChenhLech.toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] text-rose-600/80 dark:text-rose-400 text-center">
              {ca2SummaryTotals.totalVolume > 0 ? ((ca2SummaryTotals.totalChenhLech / ca2SummaryTotals.totalVolume) * 100).toFixed(1) : '0'}% Volume ứ tại sàn chia
            </div>
          </div>

          {/* Card 4: Giao thành công (GTC) */}
          <div className="bg-emerald-50/40 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 relative overflow-hidden text-center">
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300 text-xs font-bold uppercase tracking-wider mb-1">
              <span>GIAO THÀNH CÔNG (GTC)</span>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            </div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 my-1 text-center">
              {ca2SummaryTotals.totalSldGTC.toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] text-emerald-600/90 dark:text-emerald-400 text-center">
              %GTC/Vol: <strong className="font-bold">{ca2SummaryTotals.rateGtc.toFixed(2)}%</strong> &bull; %GTC/Gán: <strong className={ca2SummaryTotals.rateGtcOnGan >= 70 ? 'font-bold' : 'text-amber-600 font-bold'}>{ca2SummaryTotals.rateGtcOnGan.toFixed(2)}%</strong>
            </div>
          </div>
        </div>

        {/* Biểu đồ Cột kết hợp Đường (ComposedChart: Volume, Gán, GTC & %Gán, %GTC) */}
        <div className="pt-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Biểu Đồ Ma Trận: Volume, Gán, GTC & Tỷ Lệ Giao Ca 2 Qua Các Ngày
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              Hiển thị từ ngày gần nhất &rarr; xa nhất
            </span>
          </div>
          <div className="h-72 w-full">
            {ca2OperationalData.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu Ca 2" 
                subtitle="Không tìm thấy dữ liệu vận hành Ca 2 phù hợp với bộ lọc hiện tại" 
                heightClass="h-72" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ca2OperationalData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="displayDate" tick={{ fontSize: 10 }} />
                <YAxis 
                  yAxisId="left" 
                  tick={{ fontSize: 10 }} 
                  tickFormatter={v => `${v >= 1000 ? (v/1000).toFixed(1) + 'k' : v}`} 
                />
                <YAxis 
                  yAxisId="right" 
                  orientation="right" 
                  domain={[0, 100]} 
                  tick={{ fontSize: 10 }} 
                  tickFormatter={v => `${v}%`} 
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0]?.payload;
                    if (!item) return null;
                    return (
                      <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 text-xs space-y-1.5 min-w-[210px]">
                        <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-700 pb-1 flex justify-between">
                          <span>Ngày {item.ngay} ({item.thu})</span>
                          <span className="text-[10px] text-indigo-600 font-bold">Ca 2</span>
                        </div>
                        <div className="flex justify-between text-indigo-600 dark:text-indigo-400">
                          <span>Volume nhập:</span>
                          <strong>{item.volume.toLocaleString('vi-VN')} đơn</strong>
                        </div>
                        <div className="flex justify-between text-orange-600 dark:text-orange-400">
                          <span>SLĐ đã gán:</span>
                          <strong>{item.sldGan.toLocaleString('vi-VN')} đơn ({item.rateGan}%)</strong>
                        </div>
                        <div className="flex justify-between text-rose-600 dark:text-rose-400">
                          <span>Chênh lệch (chưa gán):</span>
                          <strong>{item.chenhLech.toLocaleString('vi-VN')} đơn</strong>
                        </div>
                        <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                          <span>SLĐ GTC (% Vol):</span>
                          <strong>{item.sldGTC.toLocaleString('vi-VN')} đơn ({item.rateGtc.toFixed(2)}%)</strong>
                        </div>
                        <div className="flex justify-between text-teal-600 dark:text-teal-400">
                          <span>% GTC / Gán:</span>
                          <strong>{item.rateGtcOnGan.toFixed(2)}%</strong>
                        </div>
                        <div className="pt-1 border-t border-slate-100 dark:border-slate-700 text-[10px] flex items-center justify-between">
                          <span className="text-slate-400">Đánh giá ca:</span>
                          <span className={`font-bold ${item.rateGan >= 50 && item.rateGtcOnGan >= 70 ? 'text-emerald-600' : 'text-amber-600'}`}>
                            {item.rateGan >= 50 && item.rateGtcOnGan >= 70 ? '✓ Đạt mục tiêu' : '⚠ Cần thúc đẩy'}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                <ReferenceLine 
                  yAxisId="right" 
                  y={50} 
                  stroke="#F97316" 
                  strokeDasharray="3 3" 
                  label={{ value: 'Target Gán ≥50%', fill: '#EA580C', fontSize: 10, position: 'insideTopLeft' }} 
                />
                <ReferenceLine 
                  yAxisId="right" 
                  y={70} 
                  stroke="#10B981" 
                  strokeDasharray="3 3" 
                  label={{ value: 'Target GTC/Gán ≥70%', fill: '#059669', fontSize: 10, position: 'insideTopRight' }} 
                />
                <Bar yAxisId="left" dataKey="volume" name="Volume Ca 2" fill="#6366F1" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar yAxisId="left" dataKey="sldGan" name="SLĐ Đã Gán" fill="#F97316" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar yAxisId="left" dataKey="sldGTC" name="SLĐ GTC" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Line yAxisId="right" type="monotone" dataKey="rateGan" name="Tỷ lệ gán (% Vol)" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line yAxisId="right" type="monotone" dataKey="rateGtc" name="% GTC / Volume" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line yAxisId="right" type="monotone" dataKey="rateGtcOnGan" name="% GTC / Gán" stroke="#14B8A6" strokeWidth={2} strokeDasharray="4 2" dot={{ r: 2.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

    
  {/* Row 1 Charts: Volume Trend, GTC Trend, and Rate Trend (SẮP XẾP NGÀY GẦN NHẤT ĐẾN XA NHẤT) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Biểu đồ 1: Xu hướng Volume theo ngày */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                1. Xu Hướng Volume Theo Ngày
              </h4>
              <p className="text-[11px] text-slate-400">Từ ngày gần nhất &rarr; xa nhất</p>
            </div>
            <span className="text-[10px] px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-300">Đơn</span>
          </div>
          <div className="h-56">
            {dailyTrends.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu Volume" 
                subtitle="Chưa có dữ liệu sản lượng trong khoảng thời gian đã lọc" 
                heightClass="h-56" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyTrends}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="displayDate" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip
                  formatter={(val: any) => [`${Number(val).toLocaleString('vi-VN')} đơn`, 'Volume']}
                  labelFormatter={(lbl) => `Ngày ${lbl}`}
                />
                <Bar dataKey="volume" fill="#F26522" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Biểu đồ 2: Xu hướng SLĐ GTC theo ngày */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                2. Xu Hướng SLĐ GTC Theo Ngày
              </h4>
              <p className="text-[11px] text-slate-400">Từ ngày gần nhất &rarr; xa nhất</p>
            </div>
            <span className="text-[10px] px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-300">Đơn GTC</span>
          </div>
          <div className="h-56">
            {dailyTrends.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu SLĐ GTC" 
                subtitle="Chưa có dữ liệu đơn giao thành công trong khoảng thời gian đã lọc" 
                heightClass="h-56" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrends}>
                <defs>
                  <linearGradient id="gtcGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="displayDate" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip
                  formatter={(val: any) => [`${Number(val).toLocaleString('vi-VN')} đơn`, 'SLĐ GTC']}
                  labelFormatter={(lbl) => `Ngày ${lbl}`}
                />
                <Area type="monotone" dataKey="sldGTC" stroke="#10B981" strokeWidth={2} fill="url(#gtcGrad)" />
              </AreaChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Biểu đồ 3: Xu hướng %GTC tổng theo ngày */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                3. Xu Hướng %GTC Tổng Theo Ngày
              </h4>
              <p className="text-[11px] text-slate-400">Từ ngày gần nhất &rarr; xa nhất</p>
            </div>
            <span className="text-[10px] px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded font-bold">%GTC</span>
          </div>
          <div className="h-56">
            {dailyTrends.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu %GTC" 
                subtitle="Chưa có dữ liệu tỷ lệ giao thành công trong khoảng thời gian đã lọc" 
                heightClass="h-56" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyTrends}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="displayDate" tick={{ fontSize: 10 }} />
                <YAxis domain={[40, 90]} tick={{ fontSize: 10 }} tickFormatter={v => `${v}%`} />
                <Tooltip
                  formatter={(val: any) => [`${val}%`, '%GTC tổng']}
                  labelFormatter={(lbl) => `Ngày ${lbl}`}
                />
                <Line type="monotone" dataKey="gtcRate" stroke="#002D72" strokeWidth={2.5} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 2 Charts: Post Office Comparisons, Backlog, Aging */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Biểu đồ 4: So sánh %GTC giữa 7 Bưu cục */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                4. So Sánh %GTC Giữa 7 Bưu Cục
              </h4>
              <p className="text-[11px] text-slate-400">Hiệu suất giao thành công tích lũy</p>
            </div>
          </div>
          <div className="h-60">
            {poSummaries.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu %GTC bưu cục" 
                subtitle="Không tìm thấy bưu cục nào phù hợp với bộ lọc hiện tại" 
                heightClass="h-60" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={poSummaries} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#334155" opacity={0.15} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} tickFormatter={v => `${v}%`} />
                <YAxis dataKey="buuCuc" type="category" tick={{ fontSize: 10 }} width={80} />
                <Tooltip formatter={(v: any) => [`${Number(v).toFixed(2)}%`, '%GTC']} />
                <Bar 
                  dataKey="gtcRate" 
                  radius={[0, 4, 4, 0]}
                  fill="#002D72"
                  onClick={(entry: any) => {
                    if (entry?.buuCuc) setSelectedBuuCuc(entry.buuCuc);
                  }}
                >
                  {poSummaries.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={entry.gtcRate < 62 ? '#EF4444' : entry.gtcRate < 67 ? '#F59E0B' : '#10B981'} 
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Biểu đồ 7: Tồn GLT và LC theo bưu cục */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                7. Tồn GLT & LC Theo Bưu Cục
              </h4>
              <p className="text-[11px] text-slate-400">Phân loại tồn Giao/Lấy/Trả và Luân chuyển</p>
            </div>
            <span className="text-[10px] text-red-600 font-bold bg-red-50 dark:bg-red-950/60 px-2 py-0.5 rounded">
              Điểm nóng
            </span>
          </div>
          <div className="h-60">
            {poSummaries.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu tồn đọng" 
                subtitle="Không tìm thấy số liệu tồn GLT hoặc LC cho bộ lọc hiện tại" 
                heightClass="h-60" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={poSummaries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="buuCuc" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" height={45} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${v}`} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10, paddingTop: 5 }} />
                <Bar dataKey="gltBacklog" name="Tồn GLT" stackId="a" fill="#EF4444" radius={[0, 0, 0, 0]} />
                <Bar dataKey="lcBacklog" name="Tồn LC" stackId="a" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Biểu đồ 8: Cơ cấu tồn đọng theo thời gian (Aging) */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                8. Cơ Cấu Tuổi Tồn GLT
              </h4>
              <p className="text-[11px] text-slate-400">Phân bố 10.928 đơn tồn theo khung giờ</p>
            </div>
          </div>
          <div className="h-60">
            {agingData.length === 0 || agingData.every(d => d.value === 0) ? (
              <ChartEmptyState 
                title="Không có đơn tồn GLT" 
                subtitle="Toàn bộ đơn hàng đã hoàn tất xử lý hoặc không có dữ liệu cho bộ lọc này" 
                heightClass="h-60" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={agingData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={2}
                  dataKey="value"
                >
                  {agingData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={AGING_COLORS[index % AGING_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => [`${Number(v).toLocaleString('vi-VN')} đơn`, 'Số lượng']} />
                <Legend wrapperStyle={{ fontSize: 9, paddingTop: 2 }} />
              </PieChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 3 Charts: Volume ranking, Salary breakdown, and Salary vs GTC */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Biểu đồ 5: Xếp hạng sản lượng 7 bưu cục */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                5. Xếp Hạng Sản Lượng 7 Bưu Cục
              </h4>
              <p className="text-[11px] text-slate-400">Sản lượng theo bộ lọc thời gian</p>
            </div>
          </div>
          <div className="h-60">
            {poSummaries.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu sản lượng bưu cục" 
                subtitle="Không tìm thấy sản lượng bưu cục theo bộ lọc hiện tại" 
                heightClass="h-60" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={poSummaries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="buuCuc" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" height={45} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v: any) => [`${Number(v).toLocaleString('vi-VN')} đơn`, 'Volume']} />
                <Bar dataKey="volume" fill="#F26522" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Biểu đồ 10: Chi phí hoa hồng theo bưu cục */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                10. Chi Phí Hoa Hồng Theo Bưu Cục
              </h4>
              <p className="text-[11px] text-slate-400">Tổng quỹ lương thực trả (VNĐ)</p>
            </div>
          </div>
          <div className="h-60">
            {poSummaries.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu hoa hồng bưu cục" 
                subtitle="Không tìm thấy chi phí hoa hồng theo bộ lọc hiện tại" 
                heightClass="h-60" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={poSummaries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="buuCuc" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" height={45} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1e6).toFixed(0)}tr`} />
                <Tooltip formatter={(v: any) => [`${Number(v).toLocaleString('vi-VN')} VNĐ`, 'Tổng lương']} />
                <Bar dataKey="totalSalary" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Biểu đồ 11: So sánh Hiệu suất (%GTC) vs Chi phí Lương */}
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                11. Hiệu Suất vs Chi Phí
              </h4>
              <p className="text-[11px] text-slate-400">%GTC so với Ngân sách Lương theo Bưu cục</p>
            </div>
          </div>
          <div className="h-60">
            {poSummaries.length === 0 ? (
              <ChartEmptyState 
                title="Không có dữ liệu hiệu suất & chi phí" 
                subtitle="Không tìm thấy dữ liệu để so sánh hiệu suất và lương" 
                heightClass="h-60" 
              />
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={poSummaries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                <XAxis dataKey="buuCuc" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" height={45} />
                <YAxis yAxisId="left" tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1e6).toFixed(0)}tr`} />
                <YAxis yAxisId="right" orientation="right" domain={[50, 80]} tick={{ fontSize: 10 }} tickFormatter={v => `${v}%`} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10, paddingTop: 5 }} />
                <Bar yAxisId="left" dataKey="totalSalary" name="Tổng lương (VNĐ)" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="gtcRate" name="%GTC" stroke="#F26522" strokeWidth={3} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Biểu đồ 9 - Xếp hạng Nhân viên Top/Bottom */}
      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              9. Bảng Xếp Hạng Hiệu Suất Bưu Tá (Top & Bottom GTC)
            </h4>
            <p className="text-[11px] text-slate-400">
              Đối chiếu năng suất giao và %GTC của từng nhân viên toàn khu vực
            </p>
          </div>
          <button
            onClick={() => setActiveTab('gtc_nhan_vien')}
            className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1"
          >
            <span>Xem chi tiết TAB Nhân viên</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Top 5 Best Performers */}
          <div className="border border-emerald-200 dark:border-emerald-900/50 rounded-lg p-3 bg-emerald-50/20 dark:bg-emerald-950/20">
            <h5 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-2 flex items-center justify-between">
              <span>🏆 Top 5 Bưu Tá Giao Thành Công Cao Nhất</span>
              <span className="text-[10px] text-slate-400">SLĐ GTC</span>
            </h5>
            <div className="space-y-2">
              {empSummaries.slice(0, 5).map((e, idx) => (
                <div key={e.maNV} className="flex items-center justify-between text-xs p-1.5 rounded bg-white dark:bg-slate-800 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200 font-bold flex items-center justify-center text-[10px]">
                      {idx + 1}
                    </span>
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-100">{e.tenNV}</span>
                      <span className="text-[10px] text-slate-400 ml-1.5">({e.buuCuc})</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {safeFormatNumber(e.tongDonGTC)} đơn
                    </span>
                    <span className="text-[10px] text-slate-400 ml-2">({safeFormatPercent(e.gtcRate, 1)})</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom 5 Need Support */}
          <div className="border border-red-200 dark:border-red-900/50 rounded-lg p-3 bg-red-50/20 dark:bg-red-950/20">
            <h5 className="text-xs font-bold text-red-700 dark:text-red-400 mb-2 flex items-center justify-between">
              <span>⚠️ Top 5 Bưu Tá Có %GTC Thấp Cần Hỗ Trợ</span>
              <span className="text-[10px] text-slate-400">%GTC</span>
            </h5>
            <div className="space-y-2">
              {empSummaries
                .filter(e => e.tongDon > 100)
                .sort((a, b) => a.gtcRate - b.gtcRate)
                .slice(0, 5)
                .map((e, idx) => (
                  <div key={e.maNV} className="flex items-center justify-between text-xs p-1.5 rounded bg-white dark:bg-slate-800 shadow-2xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 font-bold flex items-center justify-center text-[10px]">
                        {idx + 1}
                      </span>
                      <div>
                        <span className="font-bold text-slate-800 dark:text-slate-100">{e.tenNV}</span>
                        <span className="text-[10px] text-slate-400 ml-1.5">({e.buuCuc})</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-red-600 dark:text-red-400">
                        {safeFormatPercent(e.gtcRate, 1)}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-2">({safeFormatNumber(e.tongDonGTC)}/{safeFormatNumber(e.tongDon)} đơn)</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

    
  {/* =========================================================================
          MA TRẬN SỨC KHỎE VẬN HÀNH TOÀN DIỆN 5 BƯU CỤC (OPERATIONAL BALANCED SCORECARD)
          LOGIC CHUYÊN SÂU DATA ANALYST: TỔNG HỢP GTC, TỒN KHO, NHÂN SỰ, CA 2
          ========================================================================= */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden space-y-3 p-4 md:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-700">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                <HeartPulse className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Ma Trận Sức Khỏe Vận Hành Toàn Diện 7 Bưu Cục (Operational Balanced Scorecard)
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Phân tích đa chiều chuyên sâu Data Analyst: Tỷ lệ GTC chuẩn &bull; Áp lực Tồn kho &bull; Tỷ lệ Chuyên cần theo Task Nhân Sự &bull; Năng suất Ca 2 &amp; Tốc độ giao
            </p>
          </div>
          <div className="flex items-center gap-2 self-start md:self-auto">
            <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600">
              Chuẩn GHN: GTC &ge; 70% &bull; Tồn &lt; 3%
            </span>
          </div>
        </div>

        {/* 4 Chỉ số KPI Vùng Tổng Hợp */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-750/70 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Điểm Sức Khỏe TB Khu Vực</span>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5 flex items-baseline gap-1.5">
              <span>{Math.round(operationalScorecard.reduce((acc, p) => acc + p.healthScore, 0) / (operationalScorecard.length || 1))}</span>
              <span className="text-xs text-slate-400 font-semibold">/100 (Hạng B)</span>
            </div>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5 block">
              {operationalScorecard.filter(p => p.healthScore >= 65).length}/7 Bưu cục duy trì Hạng A &amp; B
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-750/70 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Tỷ Lệ GTC Trung Bình</span>
            <div className="text-xl font-black text-orange-600 dark:text-orange-400 mt-0.5 flex items-baseline gap-1.5">
              <span>{kpis.gtcRateTotal.toFixed(2)}%</span>
              <span className="text-xs text-rose-500 font-semibold">(-{(70 - kpis.gtcRateTotal).toFixed(1)}% vs Target)</span>
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 block">
              Mục tiêu toàn diện: 70.0%
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-750/70 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Tổng Đơn Tồn (GLT + LC)</span>
            <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
              {(filteredGlt.length + filteredLc.length).toLocaleString('vi-VN')}
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 block">
              {filteredGlt.length.toLocaleString('vi-VN')} GLT &bull; {filteredLc.length} Luân chuyển
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-750/70 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Quy Mô Nhân Sự Realtime</span>
            <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-0.5">
              {filterBuuCuc === 'all' ? (dataset.nhanSu.length || 81) : dataset.nhanSu.filter(r => r.buuCuc === filterBuuCuc).length} <span className="text-xs text-slate-400 font-normal">Nhân sự</span>
            </div>
            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium mt-0.5 block">
              {filterBuuCuc === 'all' ? 'Toàn bộ 7 bưu cục' : `Định biên ${filterBuuCuc}`}
            </span>
          </div>
        </div>

        {/* Bảng Chi Tiết Ma Trận Sức Khỏe Vận Hành (Cân đối 100% chiều ngang, không dùng thanh trượt ngang) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-2xs overflow-hidden">
          <table className="w-full text-xs text-left border-collapse table-fixed">
            <thead className="bg-slate-50 dark:bg-slate-750 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-2.5 w-[17%] text-center">Bưu Cục &amp; Xếp Hạng</th>
                <th className="py-2.5 px-2 w-[11%] text-center">Volume &amp; % Gán</th>
                <th className="py-2.5 px-2 w-[11%] text-center">% GTC &amp; So Target</th>
                <th className="py-2.5 px-2 w-[13%] text-center">Tồn Đọng (GLT + LC)</th>
                <th className="py-2.5 px-2 w-[11%] text-center">Nhân Sự &amp; Chuyên Cần</th>
                <th className="py-2.5 px-2 w-[10%] text-center">Hiệu Quả Ca 2</th>
                <th className="py-2.5 px-2.5 w-[18%] text-center">Định Hướng &amp; Chỉ Đạo AM</th>
                <th className="py-2.5 px-1.5 w-[9%] text-center">Chi Tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {operationalScorecard.map((item, idx) => (
                <tr key={item.buuCuc} className="hover:bg-slate-50/70 dark:hover:bg-slate-750/50 transition-colors">
                  {/* 1. Bưu Cục & Xếp Hạng */}
                  <td className="py-2.5 px-2.5">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white text-xs">
                      <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black shrink-0 ${
                        idx === 0 
                          ? 'bg-amber-500 text-white shadow-2xs' 
                          : idx === 1 
                          ? 'bg-slate-300 dark:bg-slate-600 text-slate-800 dark:text-slate-200' 
                          : idx === 2 
                          ? 'bg-amber-700 text-white' 
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                      }`}>
                        {idx + 1}
                      </span>
                      <span className="truncate">{item.buuCuc}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold border shrink-0 ${item.tierBadge}`}>
                        {item.tierLabel}
                      </span>
                      <span className="font-mono font-bold text-[10px] text-slate-600 dark:text-slate-400">
                        {item.healthScore}/100đ
                      </span>
                    </div>
                  </td>

                  {/* 2. Volume & % Gán */}
                  <td className="py-2.5 px-2 text-center">
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {safeFormatNumber(item.totalVol)}
                    </div>
                    <div className="text-[10px] text-slate-500 font-medium">
                      Gán: <strong className="text-blue-600 dark:text-blue-400">{safeFormatPercent(item.assignedRate, 1)}</strong>
                    </div>
                  </td>

                  {/* 3. % GTC & Khoảng Cách */}
                  <td className="py-2.5 px-2 text-center">
                    <div className="font-black text-xs text-slate-900 dark:text-white">
                      {safeFormatPercent(item.gtcRate, 2)}
                    </div>
                    <div className={`text-[9.5px] font-bold ${item.gtcGap >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {item.gtcGap >= 0 ? `+${safeToFixed(item.gtcGap, 1)}% vượt` : `${safeToFixed(item.gtcGap, 1)}% vs chuẩn`}
                    </div>
                  </td>

                  {/* 4. Tồn Đọng (GLT + LC) */}
                  <td className="py-2.5 px-2 text-center">
                    <div className={`font-bold text-xs ${item.totalBacklog > 2000 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'}`}>
                      {safeFormatNumber(item.totalBacklog)} đơn
                    </div>
                    <div className="text-[9.5px] text-slate-500 font-medium truncate">
                      {safeFormatNumber(item.gltCount)} GLT &bull; {safeFormatNumber(item.lcCount)} LC ({safeFormatPercent(item.backlogRate, 1)})
                    </div>
                  </td>

                  {/* 5. Nhân Sự & Chuyên Cần */}
                  <td className="py-2.5 px-2 text-center">
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {safeFormatNumber(item.totalStaff)} NV
                    </div>
                    <div className="text-[9.5px] text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                      {safeFormatNumber(item.activeStaffInPeriod)} đi làm ({safeFormatPercent(item.attendanceRate, 0)})
                    </div>
                  </td>

                  {/* 6. Hiệu Quả Ca 2 */}
                  <td className="py-2.5 px-2 text-center">
                    <div className={`font-bold text-xs ${item.ca2RateOnGan >= 60 ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {safeFormatPercent(item.ca2RateOnGan, 1)} GTC/Gán
                    </div>
                    <div className="text-[9.5px] text-slate-500 truncate">
                      {safeFormatPercent(item.ca2Rate, 1)} Vol ({safeFormatNumber(item.ca2Gtc)}/{safeFormatNumber(item.ca2Gan)})
                    </div>
                  </td>

                  {/* 7. Định Hướng Vận Hành & Chỉ Đạo AM */}
                  <td className="py-2.5 px-2.5 text-left">
                    <div className="flex items-center gap-1 mb-0.5">
                      <Target className="w-3 h-3 text-orange-600 dark:text-orange-400 shrink-0" />
                      <span className="font-bold text-orange-600 dark:text-orange-400 text-[10px] truncate">
                        {item.quadrant}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                      {item.actionDirective}
                    </div>
                  </td>

                  {/* 8. Điều Hướng Nhanh (Tinh Gọn) */}
                  <td className="py-2.5 px-1.5 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => navigateToTab('bao_cao_gtc_bc', { buuCuc: item.buuCuc })}
                        className="p-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold transition-all shadow-2xs cursor-pointer"
                        title={`Xem Báo Cáo Ngày ${item.buuCuc}`}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => navigateToTab('gtc_nhan_vien', { buuCuc: item.buuCuc })}
                        className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900 border border-blue-200 dark:border-blue-800 transition-all cursor-pointer"
                        title={`Xem Bưu tá ${item.buuCuc}`}
                      >
                        <Users className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => navigateToTab('ton_dong_glt', { buuCuc: item.buuCuc })}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900 border border-rose-200 dark:border-rose-800 transition-all cursor-pointer"
                        title={`Xem Tồn kho GLT ${item.buuCuc}`}
                      >
                        <PackageX className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* GHI CHÚ CHUYÊN MÔN DATA ANALYST: LOGIC TÍNH TOÁN, XẾP LOẠI, CÁCH SẮP XẾP & ĐÁNH GIÁ MA TRẬN SỨC KHỎE */}
        <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-750/50 border border-slate-200 dark:border-slate-700/80 text-[10px] text-slate-600 dark:text-slate-400 space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide text-[10.5px]">
            <Info className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            <span>Ghi Chú Logic Tính Toán, Xếp Loại &amp; Đánh Giá Ma Trận Sức Khỏe (Data Analyst Methodology)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 leading-relaxed">
            {/* Cột 1: Công Thức Trọng Số */}
            <div className="space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200 text-[10.5px] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-500"></span>
                <span>1. Logic Tính Điểm Sức Khỏe (Thang 100đ):</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 pl-0.5 text-[9.5px]">
                <li><strong>Tỷ lệ GTC (Trọng số 45%):</strong> Chuẩn 70% đạt trọn 45đ: <code className="bg-slate-200/70 dark:bg-slate-700 px-1 py-0.2 rounded font-mono">(%GTC / 70%) &times; 45</code>.</li>
                <li><strong>Tồn kho GLT + LC (Trọng số 25%):</strong> Khấu trừ theo tỷ lệ tồn: <code className="bg-slate-200/70 dark:bg-slate-700 px-1 py-0.2 rounded font-mono">max(0, 25 - %Tồn &times; 3.5)</code>. Tồn &le; 1.5% giữ điểm tối đa.</li>
                <li><strong>Tỷ lệ Gán đơn (Trọng số 15%):</strong> Chuẩn &ge; 95% đạt trọn 15đ: <code className="bg-slate-200/70 dark:bg-slate-700 px-1 py-0.2 rounded font-mono">(%Gán / 95%) &times; 15</code>.</li>
                <li><strong>Hiệu quả Ca 2 (Trọng số 15%):</strong> Chuẩn %GTC Ca 2 / Gán &ge; 60% đạt trọn 15đ: <code className="bg-slate-200/70 dark:bg-slate-700 px-1 py-0.2 rounded font-mono">(%GTC_Ca2_Gan / 60%) &times; 15</code> (theo dõi thêm %GTC Ca 2 / Vol).</li>
              </ul>
            </div>

            {/* Cột 2: Quy Chuẩn Xếp Hạng */}
            <div className="space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200 text-[10.5px] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                <span>2. Tiêu Chí Xếp Loại (Tier Classification):</span>
              </div>
              <div className="space-y-1 text-[9.5px]">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-300 shrink-0">Hạng A &ge; 75đ</span>
                  <span>Xuất sắc &bull; Vận hành ổn định, GTC cao, tồn kho thấp.</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-bold border border-blue-300 shrink-0">Hạng B 65-74đ</span>
                  <span>Ổn định &bull; Đạt chuẩn vận hành, cần đẩy mạnh giao ca 2.</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold border border-amber-300 shrink-0">Hạng C 55-64đ</span>
                  <span>Cần cải thiện &bull; Tỷ lệ GTC thấp hoặc tồn kho tăng cao.</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.2 rounded bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 font-bold border border-rose-300 shrink-0">Hạng D &lt; 55đ</span>
                  <span>Báo động &bull; Nghẽn hàng tồn hoặc vi phạm SLA nghiêm trọng.</span>
                </div>
              </div>
            </div>

            {/* Cột 3: Cách Sắp Xếp & Đánh Giá */}
            <div className="space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200 text-[10.5px] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                <span>3. Cách Sắp Xếp &amp; Đánh Giá Điều Hành:</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 pl-0.5 text-[9.5px]">
                <li><strong>Thứ tự sắp xếp:</strong> Tự động xếp hạng ưu tiên theo <em>Điểm Sức Khỏe tổng hợp từ cao xuống thấp (#1 &rarr; #5)</em> giúp AM nhận diện tức thì bưu cục xuất sắc và bưu cục cần can thiệp.</li>
                <li><strong>Phân vùng 4 ô chiến lược:</strong> Định vị bưu cục theo 2 trục Volume (&ge; 48k) &times; %GTC (&ge; 66%): <em>Leader</em> (Dẫn đầu), <em>Bottleneck</em> (Điểm nghẽn), <em>Agile</em> (Tinh gọn), <em>Struggling</em> (Cần vực dậy).</li>
                <li><strong>Chỉ đạo của AM:</strong> Ưu tiên can thiệp dứt điểm các bưu cục có điểm trừ tồn kho lớn (GLT &gt; 2.000 đơn hoặc LC &gt; 24h) trước khi xử lý điều phối tuyến.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          MA TRẬN 4 PHÂN VÙNG CHIẾN LƯỢC VẬN HÀNH (4-QUADRANT STRATEGIC OPERATIONS MATRIX)
          TRỤC TỌA ĐỘ: VOLUME (SẢN LƯỢNG) x % GTC (CHẤT LƯỢNG GIAO)
          ========================================================================= */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4 md:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-700">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <Compass className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Ma Trận Phân Vùng Năng Lực Vận Hành (4-Quadrant Strategic Operations Matrix)
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Định vị vị thế vận hành của 7 Bưu cục trên ma trận 2 chiều: Trục Hoành (Sản lượng Volume) &times; Trục Tung (Chất lượng GTC)
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-400 self-start sm:self-auto">
            Phân vị chuẩn: Volume trung vị 48K đơn &bull; Ngưỡng GTC chuẩn 66% - 70%
          </span>
        </div>

        {/* 4 Quadrants 2x2 Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Ô 1: DẪN ĐẦU VẬN HÀNH (High Vol, High GTC) */}
          <div className="p-4 rounded-xl border-2 border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-black text-xs uppercase tracking-wider">
                <span>🏆 PHÂN VÙNG I: DẪN ĐẦU VẬN HÀNH</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                Vol Cao &bull; GTC Cao
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Sản lượng lớn, kiểm soát tốt tỷ lệ hoàn tất. Bưu cục trụ cột giữ nhịp vận hành toàn khu vực.
            </p>
            <div className="space-y-2 pt-1">
              {operationalScorecard.filter(p => p.totalVol >= 48000 && p.gtcRate >= 66).map(po => (
                <div key={po.buuCuc} className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 shadow-2xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs">{po.buuCuc}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Vol: <strong>{safeFormatNumber(po.totalVol)}</strong> &bull; GTC: <strong className="text-emerald-600">{safeFormatPercent(po.gtcRate, 1)}</strong> &bull; Tồn: {safeFormatNumber(po.totalBacklog)}
                    </div>
                  </div>
                  <button
                    onClick={() => navigateToTab('bao_cao_gtc_bc', { buuCuc: po.buuCuc })}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    Xem chi tiết
                  </button>
                </div>
              ))}
              {operationalScorecard.filter(p => p.totalVol >= 48000 && p.gtcRate >= 66).length === 0 && (
                <div className="text-center py-4 text-xs text-slate-400 italic">
                  Hiện chưa có bưu cục nào đạt đồng thời Volume &ge; 48K và GTC &ge; 66%
                </div>
              )}
            </div>
          </div>

          {/* Ô 2: ĐIỂM NGHẼN QUÁ TẢI (High Vol, Low GTC) */}
          <div className="p-4 rounded-xl border-2 border-amber-300 dark:border-amber-800/80 bg-amber-50/40 dark:bg-amber-950/20 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-black text-xs uppercase tracking-wider">
                <span>⚠️ PHÂN VÙNG II: ĐIỂM NGHẼN QUÁ TẢI</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200">
                Vol Cao &bull; GTC Cần Cứu
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Volume dồn ứ cục bộ, tồn GLT tăng cao kéo tỷ lệ hoàn tất giảm. Trọng tâm ưu tiên hỗ trợ nguồn lực của AM Huy!
            </p>
            <div className="space-y-2 pt-1">
              {operationalScorecard.filter(p => p.totalVol >= 48000 && p.gtcRate < 66).map(po => (
                <div key={po.buuCuc} className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 shadow-2xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs">{po.buuCuc}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Vol: <strong>{safeFormatNumber(po.totalVol)}</strong> &bull; GTC: <strong className="text-amber-600">{safeFormatPercent(po.gtcRate, 1)}</strong> &bull; Tồn: <strong className="text-rose-600">{safeFormatNumber(po.totalBacklog)}</strong>
                    </div>
                  </div>
                  <button
                    onClick={() => navigateToTab('bao_cao_gtc_bc', { buuCuc: po.buuCuc })}
                    className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    Xem chi tiết
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Ô 3: TINH GỌN & HIỆU QUẢ (Low Vol, High GTC) */}
          <div className="p-4 rounded-xl border-2 border-sky-300 dark:border-sky-800/80 bg-sky-50/40 dark:bg-sky-950/20 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sky-800 dark:text-sky-300 font-black text-xs uppercase tracking-wider">
                <span>⚡ PHÂN VÙNG III: TINH GỌN &amp; HIỆU QUẢ</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 dark:bg-sky-900 text-sky-800 dark:text-sky-200">
                Vol Gọn &bull; GTC Cao
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Tuyến giao gọn gàng, xử lý dứt điểm đơn trong ngày. Có dư địa hỗ trợ san sẻ tải cho các bưu cục lân cận.
            </p>
            <div className="space-y-2 pt-1">
              {operationalScorecard.filter(p => p.totalVol < 48000 && p.gtcRate >= 66).map(po => (
                <div key={po.buuCuc} className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 shadow-2xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs">{po.buuCuc}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Vol: <strong>{safeFormatNumber(po.totalVol)}</strong> &bull; GTC: <strong className="text-sky-600">{safeFormatPercent(po.gtcRate, 1)}</strong> &bull; Tồn: {safeFormatNumber(po.totalBacklog)}
                    </div>
                  </div>
                  <button
                    onClick={() => navigateToTab('bao_cao_gtc_bc', { buuCuc: po.buuCuc })}
                    className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    Xem chi tiết
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Ô 4: CẦN GIÁM SÁT SÁT SAO (Low Vol, Low GTC) */}
          <div className="p-4 rounded-xl border-2 border-rose-300 dark:border-rose-800/80 bg-rose-50/40 dark:bg-rose-950/20 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-300 font-black text-xs uppercase tracking-wider">
                <span>🚨 PHÂN VÙNG IV: CẦN GIÁM SÁT SÁT SAO</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 dark:bg-rose-900 text-rose-800 dark:text-rose-200">
                Vol Vừa &bull; GTC Thấp
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Sản lượng không quá cao nhưng tỷ lệ hoàn tất dưới chuẩn. Cần kiểm tra bưu tá OFF, năng lực giao ca 2 và độ dài tuyến.
            </p>
            <div className="space-y-2 pt-1">
              {operationalScorecard.filter(p => p.totalVol < 48000 && p.gtcRate < 66).map(po => (
                <div key={po.buuCuc} className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 shadow-2xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs">{po.buuCuc}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Vol: <strong>{safeFormatNumber(po.totalVol)}</strong> &bull; GTC: <strong className="text-rose-600">{safeFormatPercent(po.gtcRate, 1)}</strong> &bull; Tồn: {safeFormatNumber(po.totalBacklog)}
                    </div>
                  </div>
                  <button
                    onClick={() => navigateToTab('bao_cao_gtc_bc', { buuCuc: po.buuCuc })}
                    className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    Xem chi tiết
                  </button>
                </div>
              ))}
              {operationalScorecard.filter(p => p.totalVol < 48000 && p.gtcRate < 66).length === 0 && (
                <div className="text-center py-4 text-xs text-slate-400 italic">
                  Không có bưu cục nào rơi vào vùng rủi ro kép này
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

    
      {/* =========================================================================
          MA TRẬN TUỔI TỒN ĐỌNG × BƯU CỤC (BACKLOG AGING × POST OFFICE MATRIX)
          ========================================================================= */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden p-4 md:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-700">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                <PackageX className="w-4 h-4" />
              </span>
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Ma Trận Tuổi Tồn Đọng × 7 Bưu Cục (Aging Backlog Matrix)
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Đối soát chi tiết đơn tồn kho GLT &amp; LC theo các dải thời gian SLA: Trong hạn (&lt;72h), Cận hạn (72h-120h), Cảnh báo cam (120h-192h) và Báo động đỏ (&gt;192h)
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleDrillDownGltBacklog}
              className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 flex items-center gap-1 cursor-pointer transition-colors"
              title="Mở drill-down danh sách toàn bộ đơn tồn kho"
            >
              <Eye className="w-3 h-3 text-rose-600" />
              <span>Drill-down Đơn Tồn</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-2xs overflow-hidden">
          <table className="w-full text-xs text-left border-collapse table-fixed">
            <thead className="bg-slate-50 dark:bg-slate-750 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 w-[18%] text-center">Bưu Cục</th>
                <th className="py-2.5 px-2 w-[12%] text-center">Tổng Tồn (GLT+LC)</th>
                <th className="py-2.5 px-2 w-[12%] text-center">&lt; 72h (Trong SLA)</th>
                <th className="py-2.5 px-2 w-[12%] text-center">72h - 120h (Cận hạn)</th>
                <th className="py-2.5 px-2 w-[13%] text-center">120h - 192h (Trễ SLA)</th>
                <th className="py-2.5 px-2 w-[11%] text-center">&gt; 192h (Nguy cấp)</th>
                <th className="py-2.5 px-2 w-[11%] text-center">Tồn LC</th>
                <th className="py-2.5 px-2 w-[11%] text-center">Mức Rủi Ro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {backlogAgingMatrix.map(row => (
                <tr key={row.buuCuc} className="hover:bg-slate-50/70 dark:hover:bg-slate-750/50 transition-colors">
                  <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-orange-600" />
                    <span className="truncate">{row.buuCuc}</span>
                  </td>
                  <td className="py-2.5 px-2 text-center font-bold text-slate-900 dark:text-white">
                    {safeFormatNumber(row.totalBacklog)}
                    <span className="text-[10px] text-slate-400 block font-normal">({safeFormatPercent(row.backlogRate, 1)} Vol)</span>
                  </td>
                  <td className="py-2.5 px-2 text-center font-semibold text-emerald-600 dark:text-emerald-400">
                    {row.under72.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-2 text-center font-semibold text-amber-600 dark:text-amber-400">
                    {row.from72to120.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <span className={`px-2 py-0.5 rounded font-bold ${
                      row.from120to192 > 0 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'text-slate-400'
                    }`}>
                      {row.from120to192}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <span className={`px-2 py-0.5 rounded font-bold ${
                      row.over192 > 0 ? 'bg-rose-600 text-white animate-pulse' : 'text-slate-400'
                    }`}>
                      {row.over192}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-center font-medium text-blue-600 dark:text-blue-400">
                    {row.totalLc}
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${row.riskBadge}`}>
                      {row.riskLevel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

  {/* PERIODIC COMPARISON SECTION (SO SÁNH THEO TUẦN VÀ THEO THÁNG) */}
      <PeriodicComparisonSection
        gtcBcList={dataset.gtcBuuCuc}
        gtcNvList={dataset.gtcNhanVien}
        hhList={dataset.hoaHongNgay}
        availableWeeks={availableWeeks}
        availableMonths={availableMonths}
      />

    
  {/* =========================================================================
          BẢNG ĐÁNH GIÁ & NHẬN ĐỊNH VẬN HÀNH SẮC BÉN CỦA AREA MANAGER
          TƯ DUY ĐIỀU HÀNH THỰC TẾ • MAP ĐÚNG THEO BỘ LỌC ĐANG CHỌN • BÓC TÁCH BẢN CHẤT
          ========================================================================= */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden p-4 md:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-700">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400">
                <Target className="w-4 h-4" />
              </span>
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Bảng Đánh Giá &amp; Nhận Định Vận Hành Sắc Bén Của Area Manager
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Phân tích đa chiều chuyên sâu theo dữ liệu thực tế đang lọc: Bóc tách nguyên nhân cốt lõi &amp; Đưa ra chỉ đạo hành động trực tiếp cho từng Bưu cục
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>
                {filterBuuCuc === 'all' ? 'Toàn 7 Bưu Cục' : filterBuuCuc} &bull; {effectiveDates.length > 0 && effectiveDates.length < allUniqueDatesDesc.length ? `${effectiveDates.length} ngày chọn lọc` : 'Toàn kỳ'}
              </span>
            </span>
          </div>
        </div>

        {/* Bảng Đánh Giá Chi Tiết */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-2xs overflow-hidden">
          <table className="w-full text-xs text-left border-collapse table-fixed">
            <thead className="bg-slate-100 dark:bg-slate-750 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 w-[17%] text-center">Bưu Cục &amp; Vị Thế</th>
                <th className="py-2.5 px-2.5 w-[14%] text-center">Chỉ Số Trọng Yếu</th>
                <th className="py-2.5 px-2.5 w-[13%] text-center">Hiệu Suất &amp; Chi Phí</th>
                <th className="py-2.5 px-3 w-[28%] text-center">Bóc Tách Bản Chất &amp; Nguyên Nhân Gốc</th>
                <th className="py-2.5 px-3 w-[28%] text-center">Chỉ Đạo Hành Động Tức Thì Của AM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {poAssessments.map((item) => (
                <tr key={item.buuCuc} className="hover:bg-slate-50/70 dark:hover:bg-slate-750/50 transition-colors">
                  {/* 1. Bưu Cục & Vị Thế */}
                  <td className="py-3 px-3 align-top">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-xs">
                      <Building2 className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      <span className="truncate">{item.buuCuc}</span>
                    </div>
                    <div className="mt-1 space-y-1">
                      <div className={`inline-block px-2 py-0.5 rounded-md text-[9.5px] font-extrabold border ${item.roleColor}`}>
                        {item.roleTitle}
                      </div>
                      <div>
                        <span className={`inline-block px-2 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider ${item.priorityColor}`}>
                          {item.priorityText}
                        </span>
                      </div>
                    </div>
                  </td>

                  {/* 2. Chỉ Số Trọng Yếu */}
                  <td className="py-3 px-2.5 text-center align-top space-y-1">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Tỷ Lệ GTC:</span>
                      <span className="font-black text-xs text-slate-900 dark:text-white">{safeFormatPercent(item.gtcRate, 2)}</span>
                      <span className={`text-[9.5px] font-bold ml-1 ${item.gtcGap >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        ({item.gtcGap >= 0 ? `+${safeToFixed(item.gtcGap, 1)}%` : `${safeToFixed(item.gtcGap, 1)}%`})
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Gán: <strong className="text-blue-600 dark:text-blue-400 font-bold">{safeFormatPercent(item.assignedRate, 1)}</strong>
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-300">
                      Tồn: <strong className={item.totalBacklog > 2000 ? 'text-rose-600 font-bold' : 'font-semibold'}>
                        {safeFormatNumber(item.totalBacklog)} đơn
                      </strong> ({safeFormatPercent(item.backlogRatio, 1)})
                    </div>
                    {(item.overdue192h > 0 || item.overdue120h > 0) && (
                      <div className="pt-0.5">
                        {item.overdue192h > 0 && (
                          <span className="inline-block px-1.5 py-0.2 rounded bg-rose-600 text-white font-bold text-[9px] mr-1">
                            {safeFormatNumber(item.overdue192h)} đơn &gt;192h
                          </span>
                        )}
                        {item.overdue120h > 0 && (
                          <span className="inline-block px-1.5 py-0.2 rounded bg-amber-500 text-white font-bold text-[9px]">
                            {safeFormatNumber(item.overdue120h)} đơn &gt;120h
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  {/* 3. Hiệu Suất & Chi Phí */}
                  <td className="py-3 px-2.5 text-center align-top space-y-1">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Bưu Tá Giao:</span>
                      <span className="font-bold text-xs text-slate-900 dark:text-white">
                        {safeFormatNumber(item.activeCouriers)}/{safeFormatNumber(item.totalStaff)} NV
                      </span>
                      <span className="text-[9.5px] text-emerald-600 dark:text-emerald-400 font-semibold ml-1">
                        ({safeFormatPercent(item.attendancePct, 0)})
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Năng suất: <strong className="text-slate-800 dark:text-slate-200">{safeFormatNumber(item.ordersPerCourier)} đơn/NV</strong>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Lương/GTC: <strong className="text-emerald-600 dark:text-emerald-400">{safeFormatNumber(item.costPerDeliveredOrder)}đ</strong>
                    </div>
                    <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                      Ca 2: {safeFormatPercent(item.ca2RateOnGan, 1)} GTC/Gán
                    </div>
                    <div className="text-[9.5px] text-slate-500">
                      ({safeFormatPercent(item.ca2Rate, 1)} Vol &bull; {safeFormatNumber(item.ca2Gtc)}/{safeFormatNumber(item.ca2Gan)})
                    </div>
                  </td>

                  {/* 4. Bóc Tách Bản Chất & Nguyên Nhân Gốc */}
                  <td className="py-3 px-3 align-top">
                    <div className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed font-normal bg-slate-50/70 dark:bg-slate-750/50 p-2 rounded-lg border border-slate-200/60 dark:border-slate-700/60">
                      {item.diagnosisAnalysis}
                    </div>
                  </td>

                  {/* 5. Chỉ Đạo Hành Động Tức Thì Của AM */}
                  <td className="py-3 px-3 align-top">
                    <div className="text-[11px] text-slate-800 dark:text-slate-100 leading-relaxed font-medium bg-orange-50/50 dark:bg-orange-950/20 p-2 rounded-lg border border-orange-200/70 dark:border-orange-900/40">
                      {item.amActionPlan}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    
      {/* =========================================================================
          SECTION 9: UNIFIED DRILL-DOWN MODAL INTERACTION
          ========================================================================= */}
      <UnifiedDrillDownModal
        isOpen={drillDownState.isOpen}
        onClose={closeDrillDown}
        title={drillDownState.title}
        subtitle={drillDownState.subtitle}
        appliedFilters={drillDownState.appliedFilters}
        data={drillDownState.data}
        columns={drillDownState.columns}
        summaryKpis={drillDownState.summaryKpis}
        exportFileName={drillDownState.exportFileName}
        searchPlaceholder={drillDownState.searchPlaceholder}
      />

    </div>
  );
};

export default React.memo(OverviewTab);
