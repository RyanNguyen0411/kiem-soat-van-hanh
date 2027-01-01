import React, { useState, useMemo } from 'react';
import { 
  Building2, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  Calendar, 
  FileSpreadsheet, 
  Download, 
  Search, 
  UserX, 
  ChevronUp,
  ChevronDown,
  Send,
  Camera,
  Settings,
  RefreshCw,
  X,
  Check,
  CheckCircle
} from 'lucide-react';
import { useDashboard } from '../context/DashboardContext';
import { useAuth } from '../context/AuthContext';
import { sortDatesDesc } from '../utils/dateEngine';
import { exportToCSV } from '../services/excelExportService';
import { normalizePostOfficeName, normalizeDate } from '../utils/normalizationEngine';
import { safeToFixed, safeFormatPercent } from '../utils';
import { StaffStatusFilterSelect } from '../components/common/StaffStatusFilterSelect';
import { buildStaffStatusSets, matchesStaffWorkStatus, type StaffWorkStatusFilter } from '../utils/staffStatusFilter';
import nhanSuFallbackSnapshot from '../data/snapshots/nhan_su.json';
import { 
  capturePostOfficeCard, 
  sendPhotoToTelegram, 
  downloadBlobAsFile, 
  testTelegramBotConnection, 
  getStoredTelegramConfig, 
  saveStoredTelegramConfig, 
  type TelegramConfig 
} from '../services/telegramService';

export const BaoCaoGtcBcTab: React.FC = () => {
  const { 
    dataset, 
    selectedBuuCucGlobal, 
    selectedDateGlobal, 
    setSelectedBuuCucGlobal, 
    setSelectedDateGlobal 
  } = useDashboard();
  const { currentUser } = useAuth();
  const isStaff = currentUser?.role === 'post_office_staff';
  const assignedPo = currentUser?.assignedPostOffice;

  const lastPushedBcRef = React.useRef<string>(isStaff && assignedPo ? assignedPo : (selectedBuuCucGlobal || 'all'));
  const lastPushedDateRef = React.useRef<string>(selectedDateGlobal || 'all');

  // Extract all available operational dates sorted from newest to oldest (Gần nhất -> Xa nhất)
  const allUniqueDatesDesc = useMemo(() => {
    const rawDates = [
      ...dataset.gtcNhanVien.map(r => r.ngay),
      ...dataset.gtcBuuCuc.map(r => r.ngay),
      ...dataset.hoaHongNgay.map(r => r.ngay)
    ].filter(Boolean);
    return sortDatesDesc([...new Set(rawDates)]);
  }, [dataset.gtcNhanVien, dataset.gtcBuuCuc, dataset.hoaHongNgay]);

  // Luôn mặc định và tự động chuyển về ngày mới nhất khi hiển thị (hoặc ngày điều hướng toàn cục nếu có)
  const latestDate = allUniqueDatesDesc[0] || '';
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    selectedDateGlobal && selectedDateGlobal !== 'all' ? selectedDateGlobal : latestDate
  );
  const prevLatestRef = React.useRef<string>(latestDate);

  // Khi hiển thị hoặc khi dataset cập nhật -> luôn nạp data ở ngày mới nhất nếu chưa có ngày lọc toàn cục
  React.useEffect(() => {
    if (selectedDateGlobal !== lastPushedDateRef.current) {
      lastPushedDateRef.current = selectedDateGlobal || 'all';
      if (selectedDateGlobal && selectedDateGlobal !== 'all' && allUniqueDatesDesc.includes(selectedDateGlobal)) {
        setSelectedDate(selectedDateGlobal);
        return;
      }
    }
    if (allUniqueDatesDesc.length > 0 && allUniqueDatesDesc[0] !== prevLatestRef.current) {
      prevLatestRef.current = allUniqueDatesDesc[0];
      setSelectedDate(allUniqueDatesDesc[0]);
    }
  }, [allUniqueDatesDesc, selectedDateGlobal]);

  // Filters - Nhân viên bưu cục tự động khóa chặt bưu cục của mình
  const [selectedBuuCuc, setSelectedBuuCuc] = useState<string>(() =>
    isStaff && assignedPo ? assignedPo : (selectedBuuCucGlobal || 'all')
  );

  // Đồng bộ với bộ lọc điều hướng toàn hệ thống
  React.useEffect(() => {
    if (isStaff && assignedPo) {
      setSelectedBuuCuc(assignedPo);
      return;
    }
    if (selectedBuuCucGlobal !== lastPushedBcRef.current) {
      lastPushedBcRef.current = selectedBuuCucGlobal || 'all';
      setSelectedBuuCuc(selectedBuuCucGlobal || 'all');
    }
  }, [selectedBuuCucGlobal, isStaff, assignedPo]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'alert_only' | 'off_only'>('all');
  const [staffStatusFilter, setStaffStatusFilter] = useState<StaffWorkStatusFilter>('all');
  const [showKpis, setShowKpis] = useState<boolean>(true);

  const staffStatusSets = useMemo(
    () => buildStaffStatusSets(dataset),
    [dataset.nhanSu, dataset.nghiViec]
  );

  // Telegram Bot Integration State
  const [showTelegramModal, setShowTelegramModal] = useState<boolean>(false);
  const [telegramConfig, setTelegramConfig] = useState<TelegramConfig>(getStoredTelegramConfig);
  const [showConfigSettings, setShowConfigSettings] = useState<boolean>(false);
  const [botTestStatus, setBotTestStatus] = useState<{ testing: boolean; message?: string; ok?: boolean } | null>(null);
  const [sendScope, setSendScope] = useState<'all' | 'selected'>('all');
  const [isBatchSending, setIsBatchSending] = useState<boolean>(false);
  const [isBatchDownloading, setIsBatchDownloading] = useState<boolean>(false);
  const [sendingSinglePo, setSendingSinglePo] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    logs: { po: string; status: 'pending' | 'capturing' | 'sending' | 'success' | 'error'; message?: string }[];
  }>({ current: 0, total: 0, logs: [] });
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error' | 'info', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Month key of the selected date (e.g. "11/2026")
  const currentMonthKey = useMemo(() => {
    if (!selectedDate || !selectedDate.includes('/')) return '11/2026';
    return selectedDate.slice(3);
  }, [selectedDate]);

  // Parse date into timestamp safely using normalizeDate from normalizationEngine
  const parseDateMs = (d: string) => {
    if (!d) return 0;
    const norm = normalizeDate(d);
    if (norm.isValid && norm.dateObj) {
      return norm.dateObj.getTime();
    }
    if (d.includes('/')) {
      const [day, m, y] = d.split('/').map(Number);
      if (day && m && y) return new Date(y, m - 1, day, 12, 0, 0).getTime();
    }
    return 0;
  };

  // Helper to safely match dates regardless of format variance
  const isDateMatch = (d1?: string, d2?: string): boolean => {
    if (!d1 || !d2) return false;
    if (d1.trim() === d2.trim()) return true;
    const n1 = normalizeDate(d1).standard;
    const n2 = normalizeDate(d2).standard;
    return Boolean(n1 && n2 && n1 === n2);
  };

  // Helper to safely match staff ID
  const isMaNvMatch = (id1?: string, id2?: string): boolean => {
    if (!id1 || !id2) return false;
    return id1.trim() === id2.trim();
  };

  // Combine dataset.nhanSu with fallback snapshot if dataset.nhanSu is empty or has fewer staff
  const effectiveNhanSu = useMemo(() => {
    const live = dataset.nhanSu || [];
    if (live.length >= 50) return live;
    const snapList = (nhanSuFallbackSnapshot as typeof dataset.nhanSu) || [];
    if (live.length === 0) return snapList;
    const liveIds = new Set(live.map(s => s.maNV.trim()));
    const merged = [...live];
    snapList.forEach(s => {
      if (!liveIds.has(s.maNV.trim())) {
        merged.push(s);
      }
    });
    return merged;
  }, [dataset.nhanSu]);

  // Distinct operating dates in this month up to selectedDate
  // Includes all calendar dates from day 1 to selectedDate, plus any dates present in datasets
  const monthOperatingDates = useMemo(() => {
    const datesSet = new Set<string>();

    // 1. Generate all calendar days from Day 1 up to target day in current month
    if (selectedDate && selectedDate.includes('/')) {
      const parts = selectedDate.split('/');
      if (parts.length >= 3) {
        const targetDay = parseInt(parts[0], 10);
        const targetMonth = parseInt(parts[1], 10);
        const targetYear = parseInt(parts[2], 10);
        if (targetDay > 0 && targetMonth > 0 && targetYear > 0) {
          for (let d = 1; d <= targetDay; d++) {
            const dd = String(d).padStart(2, '0');
            const mm = String(targetMonth).padStart(2, '0');
            datesSet.add(`${dd}/${mm}/${targetYear}`);
          }
        }
      }
    }

    // 2. Also incorporate any actual operating dates found in datasets
    const targetMs = parseDateMs(selectedDate);
    const rawDates = [
      ...dataset.hoaHongNgay.map(r => r.ngay),
      ...dataset.gtcNhanVien.map(r => r.ngay),
      ...dataset.gtcBuuCuc.map(r => r.ngay)
    ].filter(Boolean);

    rawDates.forEach(d => {
      const norm = normalizeDate(d);
      const std = norm.standard || d;
      if (std.slice(3) === currentMonthKey && parseDateMs(d) <= targetMs) {
        datesSet.add(std);
      }
    });

    return sortDatesDesc([...datesSet]);
  }, [dataset.hoaHongNgay, dataset.gtcNhanVien, dataset.gtcBuuCuc, currentMonthKey, selectedDate]);

  // Total operating days in month up to selectedDate
  const totalMonthDaysSoFar = useMemo(() => {
    return monthOperatingDates.length > 0 ? monthOperatingDates.length : 1;
  }, [monthOperatingDates]);

  // Official list of post offices in the region (aligned with Task "Nhân sự")
  const postOfficesList = useMemo(() => {
    if (isStaff && assignedPo) return [assignedPo];
    const fromNs = [...new Set(effectiveNhanSu.map(r => normalizePostOfficeName(r.buuCuc)))].filter(Boolean);
    if (fromNs.length > 0) return fromNs.sort();
    return ['(LAN) Bến Lức', '(LAN) Cần Đước 1', '(LAN) Cần Giuộc', '(LAN) Phước Lý', '(LAN) Rạch Kiến', '(LAN) Tầm Vu', '(LAN) Tân Tập'];
  }, [effectiveNhanSu, isStaff, assignedPo]);

  // Active delivery workforce (NVPTTT / Bưu tá giao nhận) in Task "Nhân sự" (Real-time roster)
  const activeDeliveryStaffInNs = useMemo(() => {
    return effectiveNhanSu.filter(s => {
      // Exclude Tran Trong Phu (NVXL) and AM Nguyen Hoang Huy from delivery staff
      if (s.maNV === '3175777') return false;
      const cv = (s.chucVu || '').toLowerCase();
      const isNvpttt = s.chucVu === 'Business Development Field Executive' ||
        (!cv.includes('operations executive') &&
         !cv.includes('area manager') &&
         !cv.includes('nvxl') &&
         !cv.includes('điều phối') &&
         !cv.includes('dieu phoi'));
      return isNvpttt;
    });
  }, [effectiveNhanSu]);

  // Lookup map of all active staff in Task "Nhân sự" for quick cross-referencing
  const nhanSuActiveMap = useMemo(() => {
    return new Map(effectiveNhanSu.map(s => [s.maNV.trim(), s]));
  }, [effectiveNhanSu]);

  // Build structured data for each post office on selectedDate
  const postOfficeReportData = useMemo(() => {
    const targetMs = parseDateMs(selectedDate);

    // Pre-indexed Maps for O(1) instantaneous lookups (eliminates millions of linear find iterations)
    const hhDateMap = new Map<string, typeof dataset.hoaHongNgay[0]>();
    dataset.hoaHongNgay.forEach(r => {
      const id = (r.maNV || '').trim();
      const d = (r.ngay || '').trim();
      if (id && d) {
        hhDateMap.set(`${id}_${d}`, r);
        const norm = normalizeDate(d).standard;
        if (norm && norm !== d) {
          hhDateMap.set(`${id}_${norm}`, r);
        }
      }
    });

    const gtcDateMap = new Map<string, typeof dataset.gtcNhanVien[0]>();
    dataset.gtcNhanVien.forEach(r => {
      const id = (r.maNV || '').trim();
      const d = (r.ngay || '').trim();
      if (id && d) {
        gtcDateMap.set(`${id}_${d}`, r);
        const norm = normalizeDate(d).standard;
        if (norm && norm !== d) {
          gtcDateMap.set(`${id}_${norm}`, r);
        }
      }
    });

    return postOfficesList.map(po => {
      // 1. All active NVPTTT belonging to this post office in Task "Nhân sự" (Real-time roster)
      const poStaffFromNs = activeDeliveryStaffInNs.filter(s => normalizePostOfficeName(s.buuCuc) === po);

      // Separate staff in roster by hire date vs selectedDate
      const notYetJoinedStaff = poStaffFromNs.filter(m => {
        const staffHireMs = parseDateMs(m.ngayVaoLam);
        return targetMs > 0 && staffHireMs > 0 && staffHireMs > targetMs;
      });

      // 2. Delivery staff who worked on selectedDate (active delivery in gtcNhanVien)
      const activeRows = dataset.gtcNhanVien.filter(
        r => normalizePostOfficeName(r.buuCuc) === po && 
             isDateMatch(r.ngay, selectedDate) && 
             (r.tongDon || 0) > 0 && 
             !isMaNvMatch(r.maNV, '3175777')
      );
      const activeMap = new Map(activeRows.map(r => [r.maNV.trim(), r]));

      // Any active delivery staff in activeRows not in poStaffFromNs should be included in roster
      const extraActiveStaff = activeRows
        .filter(r => !poStaffFromNs.some(s => isMaNvMatch(s.maNV, r.maNV)))
        .map(r => ({
          maNV: r.maNV.trim(),
          tenNV: r.tenNV,
          chucVu: 'Business Development Field Executive',
          buuCuc: po,
          loaiHD: 'HĐLĐ',
          nhomThamNien: '',
          ngayVaoLam: '01/01/2026',
          trangThai: 'Đang làm việc'
        }));
      const poRosterInNs = [...poStaffFromNs, ...extraActiveStaff];

      // 3. Process active staff records with highlight flags
      const activeStaff = activeRows.map(r => {
        const isLowAssigned = (r.tongDon || 0) < 30; // SLĐ Gán < 30 đơn (mức tối thiểu 30)
        const isLowGtc = (r.tongDonGTC || 0) < 20;     // SLĐ GTC < 20 đơn (mức tối thiểu 20)
        const isHighlighted = isLowAssigned || isLowGtc;
        const gtcRate = r.tongDon > 0 ? (r.tongDonGTC / r.tongDon) * 100 : 0;

        // Cross-reference with Task "Nhân sự"
        const nsRecord = nhanSuActiveMap.get(r.maNV.trim());

        return {
          ...r,
          gtcRate,
          isLowAssigned,
          isLowGtc,
          isHighlighted,
          loaiHD: nsRecord?.loaiHD || 'HĐLĐ',
          nhomThamNien: nsRecord?.nhomThamNien || ''
        };
      }).sort((a, b) => b.tongDon - a.tongDon); // Sort by highest assigned orders down

      // 4. Special logic: Nhân viên chuyên lấy hàng tại bưu cục (LAN) Rạch Kiến
      // 2 nhân viên chuyên lấy: Võ Hoàng Phúc (3178591) và Lương Tuấn Minh (3178527)
      // Chỉ phụ trách lấy hàng từ shop/đối tác, không đi giao hàng -> TÁCH RIÊNG & LOẠI KHỎI NHÓM OFF
      const isPickupSpecialist = (maNV: string, tenNV: string) => {
        if (!po.includes('Rạch Kiến')) return false;
        return (
          isMaNvMatch(maNV, '3178591') || 
          isMaNvMatch(maNV, '3178527') || 
          tenNV.includes('Võ Hoàng Phúc') || 
          tenNV.includes('Lương Tuấn Minh')
        );
      };

      const pickupSpecialists = poRosterInNs
        .filter(m => isPickupSpecialist(m.maNV, m.tenNV))
        .map(m => {
          // Check if employee worked on selectedDate from hoaHongNgay
          const hhRecord = dataset.hoaHongNgay.find(
            r => isMaNvMatch(r.maNV, m.maNV) && isDateMatch(r.ngay, selectedDate)
          );
          const isDateTrackedInHh = dataset.hoaHongNgay.some(r => isDateMatch(r.ngay, selectedDate));

          let isOff = false;
          if (hhRecord) {
            isOff = (hhRecord.soNgayDiLam ?? 0) <= 0 && (hhRecord.donLayTinhLuong ?? 0) <= 0;
          } else if (isDateTrackedInHh) {
            isOff = true;
          } else {
            isOff = false;
          }

          return {
            maNV: m.maNV,
            tenNV: m.tenNV,
            buuCuc: po,
            chucVu: 'NVPTTT (Chuyên Lấy Hàng)',
            loaiHD: m.loaiHD,
            nhomThamNien: m.nhomThamNien,
            ngayVaoLam: m.ngayVaoLam,
            isOff,
            statusText: isOff ? 'OFF ngày' : 'Bình thường'
          };
        });

      // Hàm kiểm tra một nhân viên có OFF vào ngày cụ thể dateStr theo logic chuẩn của AM Huy:
      // + Nếu nhân viên không phát sinh đơn giao hoặc đơn lấy thì ghi nhận là off (đối chiếu sheet "Hoa hồng ngày" & "GTC Nhân viên")
      // + Nếu NV không phát sinh thu nhập thì ghi nhận là OFF (đối chiếu sheet "Hoa hồng ngày")
      const isStaffOffOnDate = (maNV: string, dateStr: string): boolean => {
        const cleanId = (maNV || '').trim();
        // Nếu là ngày được chọn và có trong danh sách giao hàng thực tế -> Đang đi làm, KHÔNG OFF
        if (isDateMatch(dateStr, selectedDate) && activeMap.has(cleanId)) return false;

        const normDate = normalizeDate(dateStr).standard || dateStr;
        const key = `${cleanId}_${normDate}`;
        const hh = hhDateMap.get(key) || hhDateMap.get(`${cleanId}_${dateStr}`);
        const gtc = gtcDateMap.get(key) || gtcDateMap.get(`${cleanId}_${dateStr}`);

        const hasDelivery = (gtc?.tongDon || 0) > 0 || 
                            (hh?.soDonGanGiao || 0) > 0 || 
                            (hh?.donGiaoTinhLuong || 0) > 0;

        const hasPickup = (hh?.soDonGanLay || 0) > 0 || 
                          (hh?.donLayTinhLuong || 0) > 0;

        const income = (hh?.luongHHNgay || 0) + (hh?.tongLuong || 0);
        const workDays = hh?.soNgayDiLam || 0;

        // 1. Nếu không phát sinh đơn giao hoặc đơn lấy -> Ghi nhận là OFF
        if (!hasDelivery && !hasPickup) return true;

        // 2. Nếu không phát sinh thu nhập (hoặc lương hoa hồng 0đ/không hiển thị và ngày công 0) -> Ghi nhận là OFF
        if (income <= 0 && workDays <= 0 && (gtc?.tongDon || 0) <= 0) return true;

        return false;
      };

      // 5. Xác định nhân viên OFF ngày selectedDate và thống kê số ngày OFF trong tháng
      // =========================================================================
      // CHUẨN HÓA LOGIC TÍNH OFF:
      // + Lấy dữ liệu thống kê trong tháng hiện tại. Thống kê được số ngày NV đã OFF trong tháng thông qua logic tính off
      // + Nếu nhân viên không phát sinh đơn giao hoặc đơn lấy thì ghi nhận là off (đối chiếu sheet "Hoa hồng ngày")
      // + Nếu NV không phát sinh thu nhập thì ghi nhận là OFF (đối chiếu sheet "Hoa hồng ngày")
      // + Nếu đối chiếu với Task Nhân Sự mà không có tên thì là nhân viên đã nghỉ việc hoàn toàn, không liệt kê vào dữ liệu OFF Ngày.
      // =========================================================================
      const offStaff = poRosterInNs
        .filter(m => {
          // Đối chiếu Task Nhân Sự: Không có tên thì là nhân viên đã nghỉ việc hoàn toàn -> KHÔNG LIỆT KÊ
          if (!nhanSuActiveMap.has(m.maNV)) return false;

          // Nhân viên nhận việc sau ngày đối chiếu -> Chưa vào làm, KHÔNG đưa vào OFF
          const staffHireMs = parseDateMs(m.ngayVaoLam);
          if (targetMs > 0 && staffHireMs > 0 && staffHireMs > targetMs) return false;

          // Loại trừ nhân viên chuyên lấy đối tác (đã có khối riêng tại Rạch Kiến)
          if (isPickupSpecialist(m.maNV, m.tenNV)) return false;

          // Kiểm tra xem nhân viên có OFF tại selectedDate hay không
          return isStaffOffOnDate(m.maNV, selectedDate);
        })
        .map(m => {
          const staffHireMs = parseDateMs(m.ngayVaoLam);

          // Các ngày vận hành trong tháng tính từ ngày vào làm của nhân viên đến selectedDate
          const possibleOperatingDates = monthOperatingDates.filter(d => {
            if (!staffHireMs || targetMs <= 0) return true;
            return parseDateMs(d) >= staffHireMs;
          });
          const expectedWorkDays = possibleOperatingDates.length > 0 ? possibleOperatingDates.length : 1;

          // Thống kê số ngày NV đã OFF trong tháng thông qua logic tính off chuẩn
          let offDaysInMonth = 0;
          possibleOperatingDates.forEach(d => {
            if (isStaffOffOnDate(m.maNV, d)) {
              offDaysInMonth++;
            }
          });

          // Số ngày đã đi làm = Tổng ngày vận hành trừ đi số ngày đã OFF
          const workedDaysInMonth = Math.max(0, possibleOperatingDates.length - offDaysInMonth);

          const isNewRecruit = m.nhomThamNien?.includes('G01') || m.nhomThamNien?.includes('Dưới 1 tháng');

          return {
            maNV: m.maNV,
            tenNV: m.tenNV,
            buuCuc: po,
            chucVu: 'NVPTTT (Bưu tá)',
            loaiHD: m.loaiHD,
            nhomThamNien: m.nhomThamNien,
            ngayVaoLam: m.ngayVaoLam,
            isNewRecruit,
            expectedWorkDays,
            workedDaysInMonth,
            offDaysInMonth
          };
        }).sort((a, b) => b.offDaysInMonth - a.offDaysInMonth);

      // 6. Tách bạch tuyệt đối KPI cấp Bưu cục (từ gtcBuuCuc) và KPI cấp Bưu tá (từ gtcNhanVien)
      const bcRecords = dataset.gtcBuuCuc.filter(r => normalizePostOfficeName(r.buuCuc) === po && isDateMatch(r.ngay, selectedDate));
      const totalVolume = bcRecords.reduce((acc, r) => acc + (r.volume || 0), 0);
      const bcSldGan = bcRecords.reduce((acc, r) => acc + (r.sldGan || 0), 0);
      const bcSldGtc = bcRecords.reduce((acc, r) => acc + (r.sldGTC || 0), 0);
      const bcTonDong = totalVolume - bcSldGtc;
      const bcGanRate = totalVolume > 0 ? (bcSldGan / totalVolume) * 100 : 0;
      const bcGtcRate = totalVolume > 0 ? (bcSldGtc / totalVolume) * 100 : 0;

      // Chỉ số cấp Bưu tá (từ activeStaff thuộc sheet GTC Nhân viên)
      const totalSldGan = activeStaff.reduce((acc, r) => acc + (r.tongDon || 0), 0);
      const totalSldGtc = activeStaff.reduce((acc, r) => acc + (r.tongDonGTC || 0), 0);
      const totalTonDong = totalSldGan - totalSldGtc;
      const gtcRate = totalSldGan > 0 ? (totalSldGtc / totalSldGan) * 100 : 0;

      const alertCount = activeStaff.filter(r => r.isHighlighted).length;
      const calculatedTotalMembers = Math.max(poRosterInNs.length, activeStaff.length + offStaff.length + pickupSpecialists.length);

      return {
        buuCuc: po,
        totalMembers: calculatedTotalMembers, // Real-time delivery staff count from Task "Nhân sự"
        pickupSpecialists,
        deliveryStaffCount: Math.max(0, calculatedTotalMembers - pickupSpecialists.length),
        activeRosterCount: Math.max(0, calculatedTotalMembers - notYetJoinedStaff.length - pickupSpecialists.length),
        notYetJoinedStaff,
        notYetJoinedCount: notYetJoinedStaff.length,
        activeStaff,
        offStaff,
        totalVolume,
        bcSldGan,
        bcSldGtc,
        bcTonDong,
        bcGanRate,
        bcGtcRate,
        totalSldGan,
        totalSldGtc,
        totalTonDong,
        gtcRate,
        alertCount
      };
    });
  }, [postOfficesList, activeDeliveryStaffInNs, nhanSuActiveMap, dataset.gtcNhanVien, dataset.gtcBuuCuc, dataset.hoaHongNgay, selectedDate, currentMonthKey, totalMonthDaysSoFar, monthOperatingDates]);

  // Overall regional metrics for selected date (Tách rõ nguồn GTC Bưu cục và GTC Nhân viên)
  const regionalSummary = useMemo(() => {
    let totalVolume = 0;
    let totalBcGan = 0;
    let totalBcGtc = 0;
    let totalGan = 0;
    let totalGtc = 0;
    let totalActive = 0;
    let totalOff = 0;
    let totalAlerts = 0;
    let totalRoster = 0;

    postOfficeReportData.forEach(po => {
      totalVolume += po.totalVolume;
      totalBcGan += po.bcSldGan;
      totalBcGtc += po.bcSldGtc;
      totalGan += po.totalSldGan;
      totalGtc += po.totalSldGtc;
      totalActive += po.activeStaff.length;
      totalOff += po.offStaff.length;
      totalAlerts += po.alertCount;
      totalRoster += po.totalMembers;
    });

    const bcGanRate = totalVolume > 0 ? (totalBcGan / totalVolume) * 100 : 0;
    const bcGtcRate = totalVolume > 0 ? (totalBcGtc / totalVolume) * 100 : 0;
    const gtcRate = totalGan > 0 ? (totalGtc / totalGan) * 100 : 0;

    return {
      totalVolume,
      totalBcGan,
      totalBcGtc,
      bcGanRate,
      bcGtcRate,
      totalGan,
      totalGtc,
      gtcRate,
      totalActive,
      totalOff,
      totalAlerts,
      totalRoster
    };
  }, [postOfficeReportData]);

  // Filtered post offices according to UI controls
  const displayedPostOffices = useMemo(() => {
    return postOfficeReportData.filter(po => {
      if (selectedBuuCuc !== 'all' && po.buuCuc !== selectedBuuCuc) return false;
      if (statusFilter === 'alert_only' && po.alertCount === 0) return false;
      if (statusFilter === 'off_only' && po.offStaff.length === 0) return false;
      return true;
    });
  }, [postOfficeReportData, selectedBuuCuc, statusFilter]);

  // Total filtered NVPTTT roster under current post office selection
  const totalFilteredRoster = useMemo(() => {
    const targetPos = selectedBuuCuc === 'all'
      ? postOfficeReportData
      : postOfficeReportData.filter(po => po.buuCuc === selectedBuuCuc);
    return targetPos.reduce((acc, po) => acc + po.totalMembers, 0);
  }, [postOfficeReportData, selectedBuuCuc]);

  // All OFF staff under the current user filter (bưu cục & search query)
  const allFilteredOffStaff = useMemo(() => {
    const targetPos = selectedBuuCuc === 'all'
      ? postOfficeReportData
      : postOfficeReportData.filter(po => po.buuCuc === selectedBuuCuc);

    const list: (typeof postOfficeReportData[0]['offStaff'][0] & { buuCuc: string })[] = [];
    targetPos.forEach(po => {
      po.offStaff.forEach(off => {
        if (!matchesStaffWorkStatus(off.maNV, off.tenNV, staffStatusFilter, staffStatusSets)) return;
        if (!searchQuery.trim()) {
          list.push({ ...off, buuCuc: po.buuCuc });
        } else {
          const q = searchQuery.toLowerCase();
          if (off.tenNV.toLowerCase().includes(q) || off.maNV.includes(q)) {
            list.push({ ...off, buuCuc: po.buuCuc });
          }
        }
      });
    });
    return list;
  }, [postOfficeReportData, selectedBuuCuc, searchQuery, staffStatusFilter, staffStatusSets]);

  // Handle Export to CSV/Excel
  const handleExportExcel = () => {
    const headers = [
      'Bưu Cục',
      'Ngày Báo Cáo',
      'Loại Nhân Viên',
      'Mã NV',
      'Họ & Tên',
      'Chức Vụ',
      'Loại HĐ',
      'Nhóm Thâm Niên',
      'Tổng Đơn (Gán)',
      'Tổng Đơn GTC',
      'Tỷ Lệ GTC (%)',
      'Leadtime (giờ)',
      'Chuyến Đi',
      'Tồn Đọng',
      'Cảnh Báo Vận Hành',
      'Số Ngày Nghỉ Tháng',
      'Số Ngày Làm Tháng',
      'Đối Chiếu Task Nhân Sự'
    ];

    const rows: (string | number)[][] = [];

    postOfficeReportData.forEach(po => {
      // 1. Active staff rows
      po.activeStaff.forEach(nv => {
        let warningText = 'Đạt chuẩn';
        if (nv.isLowAssigned && nv.isLowGtc) warningText = 'SLĐ Gán < 30 & GTC < 20';
        else if (nv.isLowAssigned) warningText = 'SLĐ Gán < 30 đơn';
        else if (nv.isLowGtc) warningText = 'SLĐ GTC < 20 đơn';

        rows.push([
          po.buuCuc,
          selectedDate,
          'Đi giao trong ngày',
          nv.maNV,
          nv.tenNV,
          'NVPTTT (Bưu tá)',
          nv.loaiHD,
          nv.nhomThamNien || '-',
          nv.tongDon,
          nv.tongDonGTC,
          safeFormatPercent(nv.gtcRate, 1),
          nv.leadtime ? safeToFixed(nv.leadtime, 1) : '0',
          nv.chuyenDi || 1,
          nv.tonDong || 0,
          warningText,
          '-',
          '-',
          'Đang làm việc (Realtime)'
        ]);
      });

      // 2. Pickup specialist rows (Rạch Kiến - Tách riêng, không tính OFF)
      if (po.pickupSpecialists) {
        po.pickupSpecialists.forEach(sp => {
          rows.push([
            po.buuCuc,
            selectedDate,
            'NVPTTT (Chuyên lấy hàng)',
            sp.maNV,
            sp.tenNV,
            'NVPTTT (Lấy hàng)',
            sp.loaiHD,
            sp.nhomThamNien || '-',
            0,
            0,
            '-',
            '-',
            '-',
            0,
            'Chuyên lấy hàng đối tác',
            0,
            '-',
            'Đang làm việc (Realtime)'
          ]);
        });
      }

      // 3. OFF staff rows
      po.offStaff.forEach(off => {
        rows.push([
          po.buuCuc,
          selectedDate,
          'OFF (Nghỉ giao ngày)',
          off.maNV,
          off.tenNV,
          off.chucVu,
          off.loaiHD,
          off.nhomThamNien || '-',
          0,
          0,
          '0%',
          '-',
          0,
          0,
          'Nghỉ giao ngày gần nhất',
          off.offDaysInMonth,
          off.workedDaysInMonth,
          'Đang làm việc (Task Nhân Sự)'
        ]);
      });
    });

    exportToCSV(`Bao_Cao_GTC_Buu_Cuc_${selectedDate.replace(/\//g, '_')}`, headers, rows);
  };

  // Test Telegram Bot Connection
  const handleTestBot = async () => {
    setBotTestStatus({ testing: true });
    const res = await testTelegramBotConnection(telegramConfig);
    setBotTestStatus({ testing: false, message: res.message, ok: res.ok });
    if (res.ok) {
      saveStoredTelegramConfig(telegramConfig);
      showToast('success', res.message);
    } else {
      showToast('error', res.message);
    }
  };

  // Xây dựng Caption gửi Telegram chuẩn xác theo mẫu của AM Huy
  const buildTelegramCaption = (po: typeof postOfficeReportData[0]) => {
    const divider = '------------------------------------';
    
    // Khối nhân viên chuyên lấy (nếu có)
    let pickupLines = '';
    if (po.pickupSpecialists && po.pickupSpecialists.length > 0) {
      const namesList = po.pickupSpecialists.map(s => `${s.maNV} - ${s.tenNV}`).join(', ');
      pickupLines = `📦 <b>Nhân viên chuyên lấy:</b> ${po.pickupSpecialists.length} NV\n   • ${namesList}\n`;
    }

    // Khối cảnh báo năng suất
    const alertStaffList = po.activeStaff.filter(nv => nv.isHighlighted);
    let alertSection = `⚠️ <b>Cảnh báo năng suất (&lt;30 gán / &lt;20 GTC):</b> ${po.alertCount} NV`;
    if (alertStaffList.length > 0) {
      const lines = alertStaffList.map(nv => {
        const details = [];
        if (nv.isLowAssigned) details.push(`Gán ${nv.tongDon}`);
        if (nv.isLowGtc) details.push(`GTC ${nv.tongDonGTC}`);
        return `   • ${nv.maNV} - ${nv.tenNV} (${details.join(', ')})`;
      }).join('\n');
      alertSection += `\n${lines}`;
    }

    return `📊 <b>BÁO CÁO VẬN HÀNH GTC - ${po.buuCuc}</b>\n` +
      `📅 <b>Ngày đối chiếu:</b> ${selectedDate}\n` +
      `${divider}\n` +
      `👥 <b>Tổng NVPTTT tại bưu cục:</b> ${po.totalMembers} NV\n` +
      `🚚 <b>Nhân viên làm việc:</b> ${po.activeStaff.length} NV | <b>Nghỉ OFF:</b> ${po.offStaff.length} NV\n` +
      pickupLines +
      `${divider}\n` +
      `📦 <b>Volume BC:</b> ${po.totalVolume.toLocaleString('vi-VN')} đơn | <b>%GTC BC:</b> ${po.bcGtcRate.toFixed(2)}%\n` +
      `🎯 <b>Đơn Bưu tá:</b> ${po.totalSldGan.toLocaleString('vi-VN')} | <b>GTC Bưu tá:</b> ${po.totalSldGtc.toLocaleString('vi-VN')} (${po.gtcRate.toFixed(2)}%) | <b>Tồn ca BT:</b> ${po.totalTonDong.toLocaleString('vi-VN')}\n` +
      `${divider}\n` +
      alertSection;
  };

  // Send single Post Office card photo to Telegram Bot
  const handleSendSinglePoToTelegram = async (po: typeof postOfficeReportData[0]) => {
    const safeId = po.buuCuc.replace(/[^a-zA-Z0-9]/g, '_');
    const el = document.getElementById(`po-card-${safeId}`);
    if (!el) {
      showToast('error', `Không tìm thấy bảng bưu cục ${po.buuCuc}`);
      return;
    }

    try {
      setSendingSinglePo(po.buuCuc);
      showToast('info', `Đang kết xuất và gửi ảnh ${po.buuCuc}...`);
      const blob = await capturePostOfficeCard(el);

      const filename = `BaoCao_GTC_${safeId}_${selectedDate.replace(/\//g, '_')}.jpg`;
      const caption = buildTelegramCaption(po);

      const result = await sendPhotoToTelegram(blob, filename, caption, telegramConfig);

      if (result.ok) {
        showToast('success', `Đã gửi thành công ảnh bưu cục ${po.buuCuc} qua Telegram Bot!`);
      } else {
        showToast('error', `Gửi ảnh thất bại: ${result.description || 'Lỗi không xác định'}`);
      }
    } catch (err: any) {
      showToast('error', `Lỗi xử lý: ${err.message || 'Không thể tạo hoặc gửi ảnh'}`);
    } finally {
      setSendingSinglePo(null);
    }
  };

  // Download single Post Office image as high-quality JPEG
  const handleDownloadSinglePoImage = async (po: typeof postOfficeReportData[0]) => {
    const safeId = po.buuCuc.replace(/[^a-zA-Z0-9]/g, '_');
    const el = document.getElementById(`po-card-${safeId}`);
    if (!el) {
      showToast('error', `Không tìm thấy bảng ${po.buuCuc}`);
      return;
    }
    try {
      showToast('info', `Đang kết xuất hình ảnh ${po.buuCuc}...`);
      const blob = await capturePostOfficeCard(el);
      const filename = `BaoCao_GTC_${safeId}_${selectedDate.replace(/\//g, '_')}.jpg`;
      downloadBlobAsFile(blob, filename);
      showToast('success', `Đã tải hình ảnh bưu cục ${po.buuCuc} về máy!`);
    } catch (err: any) {
      showToast('error', `Lỗi tải ảnh: ${err.message || 'Không thể tạo ảnh'}`);
    }
  };

  // High-Speed Pipelined Batch Send: Chụp tuần tự siêu tốc & Đẩy song song qua Telegram Bot
  const handleStartBatchSend = async () => {
    const targetPos = sendScope === 'all' 
      ? postOfficeReportData 
      : displayedPostOffices;

    if (targetPos.length === 0) {
      showToast('error', 'Không có bưu cục nào phù hợp để gửi.');
      return;
    }

    // Đảm bảo DOM hiển thị đầy đủ bưu cục nếu đang ở chế độ xem tất cả
    if (sendScope === 'all') {
      if (selectedBuuCuc !== 'all') setSelectedBuuCuc('all');
      if (statusFilter !== 'all') setStatusFilter('all');
      if (searchQuery) setSearchQuery('');
      await new Promise(r => setTimeout(r, 80));
    }

    setIsBatchSending(true);
    const initialLogs = targetPos.map(po => ({
      po: po.buuCuc,
      status: 'pending' as const,
      message: 'Chờ xử lý...'
    }));
    setBatchProgress({ current: 0, total: targetPos.length, logs: initialLogs });

    // Pipeline: Chụp ảnh nhanh chóng và phát lệnh gửi Telegram song song (Parallel Uploads)
    const uploadTasks: Promise<boolean>[] = [];

    for (let i = 0; i < targetPos.length; i++) {
      const po = targetPos[i];
      const safeId = po.buuCuc.replace(/[^a-zA-Z0-9]/g, '_');
      const el = document.getElementById(`po-card-${safeId}`);

      if (!el) {
        setBatchProgress(prev => ({
          ...prev,
          logs: prev.logs.map((log, idx) => 
            idx === i ? { ...log, status: 'error', message: 'Không tìm thấy thẻ bưu cục' } : log
          )
        }));
        uploadTasks.push(Promise.resolve(false));
        continue;
      }

      setBatchProgress(prev => ({
        ...prev,
        logs: prev.logs.map((log, idx) => 
          idx === i ? { ...log, status: 'capturing', message: 'Đang kết xuất ảnh...' } : log
        )
      }));

      try {
        // Chụp siêu tốc bằng canvas.toBlob JPEG 90% (chỉ mất ~50-80ms/ảnh)
        const blob = await capturePostOfficeCard(el);

        setBatchProgress(prev => ({
          ...prev,
          logs: prev.logs.map((log, idx) => 
            idx === i ? { ...log, status: 'sending', message: 'Đang tải lên Telegram...' } : log
          )
        }));

        const filename = `BaoCao_GTC_${safeId}_${selectedDate.replace(/\//g, '_')}.jpg`;
        const caption = buildTelegramCaption(po);

        // Đẩy luồng gửi ngay lập tức lên mạng (Parallel Upload Stream)
        const task = sendPhotoToTelegram(blob, filename, caption, telegramConfig)
          .then(res => {
            if (res.ok) {
              setBatchProgress(prev => ({
                ...prev,
                current: prev.current + 1,
                logs: prev.logs.map((log, idx) => 
                  idx === i ? { ...log, status: 'success', message: 'Đã gửi thành công ✅' } : log
                )
              }));
              return true;
            } else {
              setBatchProgress(prev => ({
                ...prev,
                logs: prev.logs.map((log, idx) => 
                  idx === i ? { ...log, status: 'error', message: `Lỗi: ${res.description || 'Thất bại'}` } : log
                )
              }));
              return false;
            }
          })
          .catch((err: any) => {
            setBatchProgress(prev => ({
              ...prev,
              logs: prev.logs.map((log, idx) => 
                idx === i ? { ...log, status: 'error', message: `Lỗi: ${err.message || 'Lỗi gửi'}` } : log
              )
            }));
            return false;
          });

        uploadTasks.push(task);
      } catch (err: any) {
        setBatchProgress(prev => ({
          ...prev,
          logs: prev.logs.map((log, idx) => 
            idx === i ? { ...log, status: 'error', message: `Lỗi: ${err.message || 'Lỗi kết xuất'}` } : log
          )
        }));
        uploadTasks.push(Promise.resolve(false));
      }
    }

    // Chờ toàn bộ các luồng tải lên hoàn tất đồng thời
    const results = await Promise.all(uploadTasks);
    const successCount = results.filter(Boolean).length;
    const failCount = results.length - successCount;

    setIsBatchSending(false);
    if (successCount === targetPos.length) {
      showToast('success', `Đã gửi thành công siêu tốc ${successCount} tấm ảnh bưu cục qua Telegram Bot!`);
    } else if (successCount > 0) {
      showToast('info', `Đã gửi ${successCount}/${targetPos.length} bưu cục. Có ${failCount} bưu cục gặp lỗi.`);
    } else {
      showToast('error', `Không thể gửi ảnh qua Telegram. Vui lòng kiểm tra token hoặc chat ID.`);
    }
  };

  // Tải nhanh toàn bộ ảnh về máy tính
  const handleStartBatchDownload = async () => {
    const targetPos = sendScope === 'all' 
      ? postOfficeReportData 
      : displayedPostOffices;

    if (sendScope === 'all') {
      if (selectedBuuCuc !== 'all') setSelectedBuuCuc('all');
      if (statusFilter !== 'all') setStatusFilter('all');
      if (searchQuery) setSearchQuery('');
      await new Promise(r => setTimeout(r, 80));
    }

    setIsBatchDownloading(true);
    showToast('info', `Đang kết xuất và tải ${targetPos.length} tấm ảnh về máy...`);

    for (let i = 0; i < targetPos.length; i++) {
      const po = targetPos[i];
      const safeId = po.buuCuc.replace(/[^a-zA-Z0-9]/g, '_');
      const el = document.getElementById(`po-card-${safeId}`);
      if (el) {
        try {
          const blob = await capturePostOfficeCard(el);
          const filename = `BaoCao_GTC_${safeId}_${selectedDate.replace(/\//g, '_')}.jpg`;
          downloadBlobAsFile(blob, filename);
          await new Promise(r => setTimeout(r, 100));
        } catch (e) {
          console.error(e);
        }
      }
    }

    setIsBatchDownloading(false);
    showToast('success', `Đã tải toàn bộ ${targetPos.length} ảnh bưu cục về máy!`);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto px-3 sm:px-5 py-3 md:py-4">
      {/* =========================================================================
          STICKY HEADER & BỘ ĐIỀU HÀNH BÁO CÁO GTC BƯU CỤC (THU GỌN 1 HÀNG TỐI ƯU KHÔNG GIAN)
          Chế độ xem và tìm kiếm cùng hàng với bộ lọc (Ngày, Bưu cục)
          ========================================================================= */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 rounded-xl shadow-xs px-3 py-2 transition-all">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Cụm Trái: Tiêu Đề + Bộ Lọc (Ngày, Bưu Cục) + Chế Độ Xem (CÙNG HÀNG) */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Tiêu đề ngắn gọn */}
            <div className="flex items-center gap-1.5 mr-1">
              <div className="p-1.5 bg-orange-600 text-white rounded-lg shadow-2xs">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <span className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider whitespace-nowrap">
                BÁO CÁO NGÀY
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 hidden xl:inline">
                {selectedDate === allUniqueDatesDesc[0] ? 'Ngày Gần Nhất' : 'Lịch Sử'}
              </span>
              <span className="px-2 py-0.5 text-[11px] font-extrabold rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hidden md:inline">
                👥 Tổng NVPTTT: {regionalSummary.totalRoster} NV ({regionalSummary.totalActive} Làm việc • {regionalSummary.totalOff} OFF)
              </span>
            </div>

            {/* BỘ LỌC 1: Chọn Ngày */}
            <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
              <Calendar className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <label className="text-slate-500 text-[11px] font-semibold hidden sm:inline">Ngày:</label>
              <select
                value={selectedDate}
                onChange={e => {
                  const val = e.target.value;
                  setSelectedDate(val);
                  lastPushedDateRef.current = val;
                  setSelectedDateGlobal(val);
                }}
                className="bg-transparent font-bold text-slate-800 dark:text-slate-200 text-xs focus:outline-none cursor-pointer"
              >
                {allUniqueDatesDesc.map((d, idx) => (
                  <option key={d} value={d}>
                    {d} {idx === 0 ? '(Gần nhất)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* BỘ LỌC 2: Chọn Bưu Cục (Chặn không cho đổi bưu cục khác nếu là tài khoản nhân viên) */}
            {!isStaff ? (
              <select
                value={selectedBuuCuc}
                onChange={e => {
                  const val = e.target.value;
                  setSelectedBuuCuc(val);
                  lastPushedBcRef.current = val;
                  setSelectedBuuCucGlobal(val);
                }}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs rounded-lg px-2.5 py-1 font-semibold focus:ring-1 focus:ring-orange-500 focus:outline-none cursor-pointer"
              >
                <option value="all">Tất cả {postOfficesList.length} bưu cục ({regionalSummary.totalRoster} NVPTTT)</option>
                {postOfficeReportData.map(po => (
                  <option key={po.buuCuc} value={po.buuCuc}>
                    {po.buuCuc.replace('(LAN) ', '')} ({po.totalMembers} NVPTTT)
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center gap-1.5 px-2.5 py-1 bg-orange-100 dark:bg-orange-950/60 border border-orange-300 dark:border-orange-500/50 rounded-lg text-xs font-bold text-orange-700 dark:text-orange-300 shadow-2xs">
                <Building2 className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <span>{assignedPo || selectedBuuCuc}</span>
              </div>
            )}

            {/* Phân cách nhẹ */}
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block mx-0.5" />

            {/* CHẾ ĐỘ XEM: CÙNG HÀNG VỚI BỘ LỌC */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Tất cả ({regionalSummary.totalActive + regionalSummary.totalOff})
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter('alert_only')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'alert_only'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/40'
                }`}
                title="Bưu tá có < 30 gán hoặc < 20 GTC"
              >
                <AlertTriangle className="w-3 h-3 text-amber-500" />
                <span>Cảnh báo ({regionalSummary.totalAlerts})</span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter('off_only')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'off_only'
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/40'
                }`}
                title="Bưu tá không phát sinh đơn giao trong ngày"
              >
                <UserX className="w-3 h-3 text-rose-500" />
                <span>Bưu tá OFF ({regionalSummary.totalOff})</span>
              </button>
            </div>
          </div>

          {/* Cụm Phải: TÌM KIẾM (CÙNG HÀNG) + XUẤT EXCEL + THU GỌN KPI */}
          <div className="flex items-center gap-2">
            <StaffStatusFilterSelect value={staffStatusFilter} onChange={setStaffStatusFilter} compact />

            {/* TÌM KIẾM CÙNG HÀNG */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Tìm tên, mã NV..."
                className="pl-8 pr-6 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs rounded-lg w-36 sm:w-44 focus:outline-none focus:ring-1 focus:ring-orange-500 text-slate-800 dark:text-slate-200"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-600 text-xs absolute right-2 top-1/2 -translate-y-1/2"
                >
                  ✕
                </button>
              )}
            </div>

            {/* NÚT GỬI ẢNH TELEGRAM (Ẩn đối với tài khoản nhân viên) */}
            {!isStaff && (
              <button
                type="button"
                onClick={() => setShowTelegramModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer whitespace-nowrap"
                title="Gửi báo cáo danh sách nhân viên từng bưu cục dạng hình ảnh qua Bot Telegram"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Gửi Telegram</span>
              </button>
            )}

            {/* NÚT XUẤT EXCEL */}
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer whitespace-nowrap"
              title="Xuất bảng chi tiết vận hành bưu cục ra file Excel, tự động lưu trữ Google Drive &amp; mở tab mới"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Xuất Excel</span>
            </button>

            {/* NÚT THU GỌN / XEM THẺ KPI */}
            <button
              type="button"
              onClick={() => setShowKpis(!showKpis)}
              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-all cursor-pointer whitespace-nowrap"
              title={showKpis ? "Thu gọn 5 thẻ KPI tổng quan để tối ưu không gian xem" : "Mở rộng xem 5 thẻ KPI"}
            >
              {showKpis ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Thu gọn KPI</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Xem KPI</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================================
          5 THẺ KPI TỔNG QUAN KHU VỰC NGÀY GẦN NHẤT (CÓ THỂ THU GỌN / MỞ RỘNG)
          ========================================================================= */}
      {showKpis && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* KPI 1: Tổng Volume Bưu Cục */}
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
              <span>Volume BC ({selectedDate})</span>
              <Building2 className="w-4 h-4 text-orange-600" />
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white my-0.5 text-center">
              {regionalSummary.totalVolume.toLocaleString('vi-VN')}
            </div>
            <div className="text-[10px] text-slate-400 text-center">
              %Gán BC: {regionalSummary.bcGanRate.toFixed(2)}% &bull; %GTC BC: {regionalSummary.bcGtcRate.toFixed(2)}%
            </div>
          </div>

          {/* KPI 2: Tổng Đơn Giao Bưu Tá (Nguồn GTC Nhân viên) */}
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
              <span>Tổng Đơn Bưu Tá</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-xl font-black text-blue-600 dark:text-blue-400 my-0.5 text-center">
              {regionalSummary.totalGan.toLocaleString('vi-VN')}
            </div>
            <div className="text-[10px] text-slate-400 text-center">
              Nguồn GTC Nhân viên (Cấp bưu tá)
            </div>
          </div>

          {/* KPI 3: Tổng GTC Bưu Tá (Nguồn GTC Nhân viên) */}
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
              <span>GTC Bưu Tá</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 my-0.5 text-center">
              {regionalSummary.totalGtc.toLocaleString('vi-VN')}
            </div>
            <div className="text-[10px] text-emerald-600 font-bold text-center">
              Đạt {regionalSummary.gtcRate.toFixed(2)}% GTC Bưu tá
            </div>
          </div>

          {/* KPI 4: Tổng Số Lượng NVPTTT */}
          <div 
            onClick={() => setStatusFilter(statusFilter === 'off_only' ? 'all' : 'off_only')}
            className={`p-3 rounded-xl border shadow-sm text-center cursor-pointer transition-all ${
              statusFilter === 'off_only'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 ring-2 ring-rose-500'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300'
            }`}
            title="Nhấp để lọc danh sách nhân viên nghỉ OFF theo bộ lọc"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
              <span className="font-bold text-slate-700 dark:text-slate-300 uppercase text-[11px]">Tổng Số Lượng NVPTTT</span>
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 my-0.5 text-center">
              {regionalSummary.totalRoster} NVPTTT
            </div>
            <div className="text-[10px] text-slate-500 text-center flex items-center justify-center gap-1.5 flex-wrap">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                {regionalSummary.totalActive} Làm việc
              </span>
              <span>&bull;</span>
              <span className="text-rose-600 dark:text-rose-400 font-bold">
                {regionalSummary.totalOff} Nghỉ OFF
              </span>
            </div>
          </div>

          {/* KPI 5: Cảnh báo năng suất thấp */}
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 shadow-sm text-center">
            <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 text-xs font-semibold mb-1">
              <span>Cảnh Báo Năng Suất</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-xl font-black text-amber-600 dark:text-amber-400 my-0.5 text-center">
              {regionalSummary.totalAlerts} bưu tá
            </div>
            <div className="text-[10px] text-amber-600 text-center font-medium">
              &lt; 30 gán hoặc &lt; 20 GTC
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          BẢNG THỐNG KÊ NHÂN VIÊN OFF (NGHỈ LÀM VIỆC NGÀY GẦN NHẤT & THEO BỘ LỌC)
          ĐỐI CHIẾU CHUẨN TASK NHÂN SỰ & HOA HỒNG NGÀY & GTC NHÂN VIÊN
          ========================================================================= */}
      <div className="bg-white dark:bg-slate-850 rounded-xl border border-rose-200/90 dark:border-rose-900/60 shadow-sm overflow-hidden transition-all">
        <div className="p-3.5 bg-gradient-to-r from-rose-50/70 via-slate-50 to-white dark:from-rose-950/40 dark:to-slate-800 border-b border-rose-100 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-rose-800 dark:text-rose-300 uppercase tracking-wide flex items-center gap-2 flex-wrap">
                <span>BẢNG THỐNG KÊ NHÂN VIÊN OFF (NGHỈ GIAO NGÀY {selectedDate})</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-black bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  {allFilteredOffStaff.length} Bưu tá nghỉ OFF
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {selectedBuuCuc === 'all' ? 'Toàn bộ 7 bưu cục' : selectedBuuCuc} ({totalFilteredRoster} NVPTTT)
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Thống kê nhân viên không làm việc ngày gần nhất ({selectedDate}) theo bộ lọc &bull; Đối chiếu Task Nhân Sự (Loại trừ nhân sự đã nghỉ việc hoàn toàn) &bull; Thống kê số ngày đã OFF trong tháng {currentMonthKey}
              </p>
            </div>
          </div>
        </div>

        {allFilteredOffStaff.length === 0 ? (
          <div className="py-4 px-3 text-center text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex items-center justify-center gap-2 bg-emerald-50/40 dark:bg-emerald-950/20">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              Toàn bộ {totalFilteredRoster} NVPTTT theo bộ lọc ({selectedBuuCuc === 'all' ? 'Toàn khu vực Long An' : selectedBuuCuc}) đều đi làm và phát sinh gán/giao đầy đủ ngày {selectedDate}. Không có nhân viên nào nghỉ OFF.
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-rose-50/95 dark:bg-slate-850 backdrop-blur-xs text-rose-900 dark:text-rose-200 font-bold border-b border-rose-200 dark:border-slate-700 sticky top-0 z-10 shadow-2xs">
                <tr>
                  <th className="py-2.5 px-2 text-center w-[4%] min-w-[40px] whitespace-normal break-words leading-tight align-middle">STT</th>
                  <th className="py-2.5 px-3 text-center w-[14%] min-w-[120px] whitespace-normal break-words leading-tight align-middle">Bưu Cục</th>
                  <th className="py-2.5 px-3 text-center w-[9%] min-w-[75px] whitespace-normal break-words leading-tight align-middle">Mã NV</th>
                  <th className="py-2.5 px-4 text-center w-[20%] min-w-[160px] whitespace-normal break-words leading-tight align-middle">Họ & Tên</th>
                  <th className="py-2.5 px-3 text-center w-[13%] min-w-[110px] whitespace-normal break-words leading-tight align-middle">Chức Vụ / HĐ</th>
                  <th className="py-2.5 px-3 text-center w-[14%] min-w-[115px] whitespace-normal break-words leading-tight align-middle">Trạng Thái Ngày</th>
                  <th className="py-2.5 px-3 text-center w-[14%] min-w-[125px] whitespace-normal break-words leading-tight align-middle">Số Ngày Đã Nghỉ Trong Tháng</th>
                  <th className="py-2.5 px-3 text-center w-[12%] min-w-[100px] whitespace-normal break-words leading-tight align-middle">Số Ngày Đã Đi Làm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-750">
                {allFilteredOffStaff.map((off, index) => {
                  const isFrequentOff = off.offDaysInMonth >= 4;
                  return (
                    <tr key={`${off.buuCuc}-${off.maNV}`} className="hover:bg-rose-50/30 dark:hover:bg-slate-750 transition-colors">
                      {/* 1. STT */}
                      <td className="py-2.5 px-2 font-mono text-xs font-bold text-slate-500 text-center whitespace-nowrap align-middle">
                        {index + 1}
                      </td>

                      {/* 2. Bưu Cục */}
                      <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200 text-left whitespace-nowrap align-middle">
                        {off.buuCuc}
                      </td>

                      {/* 3. Mã NV */}
                      <td className="py-2.5 px-3 font-mono text-xs font-bold text-slate-600 dark:text-slate-400 text-center whitespace-nowrap align-middle">
                        {off.maNV}
                      </td>

                      {/* 4. Họ Tên */}
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white text-sm text-left whitespace-nowrap align-middle">
                        <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
                          <span>{off.tenNV}</span>
                          {off.isNewRecruit && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 whitespace-nowrap">
                              Tân Binh
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 5. Chức vụ & HĐ */}
                      <td className="py-2.5 px-3 text-left whitespace-nowrap align-middle">
                        <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {off.chucVu}
                        </div>
                        <div className="text-[10px] text-slate-400 whitespace-nowrap">
                          {off.loaiHD} {off.nhomThamNien ? `• ${off.nhomThamNien}` : ''}
                        </div>
                      </td>

                      {/* 6. Trạng Thái Ngày */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 whitespace-nowrap">
                          <UserX className="w-3 h-3" />
                          <span>Nghỉ OFF ngày {selectedDate}</span>
                        </span>
                      </td>

                      {/* 7. Số Ngày Nghỉ Trong Tháng */}
                      <td className="py-2.5 px-3 text-center font-black whitespace-nowrap align-middle">
                        <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-black whitespace-nowrap ${
                          isFrequentOff
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : off.offDaysInMonth > 0
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}>
                          {off.offDaysInMonth} ngày nghỉ
                        </span>
                      </td>

                      {/* 8. Số Ngày Đã Đi Làm */}
                      <td className="py-2.5 px-3 text-center font-bold text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                        {off.workedDaysInMonth} / {off.expectedWorkDays || totalMonthDaysSoFar} ngày
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* =========================================================================
          DANH SÁCH BẢNG CHI TIẾT TỪNG BƯU CỤC (MỖI BƯU CỤC LÀ 1 BẢNG RIÊNG)
          ========================================================================= */}
      <div className="space-y-6">
        {displayedPostOffices.map(po => {
          // Filter active staff by search query & work status
          const filteredActive = po.activeStaff.filter(nv => {
            if (!matchesStaffWorkStatus(nv.maNV, nv.tenNV, staffStatusFilter, staffStatusSets)) return false;
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            return nv.tenNV.toLowerCase().includes(q) || nv.maNV.includes(q);
          });

          // Filter off staff by search query & work status
          const filteredOff = po.offStaff.filter(nv => {
            if (!matchesStaffWorkStatus(nv.maNV, nv.tenNV, staffStatusFilter, staffStatusSets)) return false;
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            return nv.tenNV.toLowerCase().includes(q) || nv.maNV.includes(q);
          });

          const filteredPickupSpecialists = (po.pickupSpecialists || []).filter(nv => {
            if (!matchesStaffWorkStatus(nv.maNV, nv.tenNV, staffStatusFilter, staffStatusSets)) return false;
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            return nv.tenNV.toLowerCase().includes(q) || nv.maNV.includes(q);
          });

          // If filtering alert_only, hide non-alert active staff
          const finalActiveStaff = statusFilter === 'alert_only' 
            ? filteredActive.filter(nv => nv.isHighlighted)
            : statusFilter === 'off_only'
            ? []
            : filteredActive;

          // If filtering alert_only, hide off staff
          const finalOffStaff = statusFilter === 'alert_only'
            ? []
            : filteredOff;

          const safePoId = po.buuCuc.replace(/[^a-zA-Z0-9]/g, '_');

          return (
            <div 
              key={po.buuCuc}
              id={`po-card-${safePoId}`}
              className="bg-white dark:bg-slate-800 rounded-xl border border-orange-200/90 dark:border-slate-700 shadow-sm overflow-hidden transition-all"
            >
              {/* HEADER BẢNG BƯU CỤC (Theo đúng chuẩn hình đính kèm của AM Huy) */}
              <div className="p-3.5 bg-gradient-to-r from-orange-50/50 via-slate-50 to-white dark:from-slate-750 dark:to-slate-800 border-b border-orange-100 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md bg-orange-600 text-white flex items-center justify-center font-bold text-xs">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm uppercase tracking-wide flex items-center gap-2 flex-wrap">
                      <span>DANH SÁCH NHÂN VIÊN: {po.buuCuc}</span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300">
                        Tổng số lượng: {po.totalMembers} NVPTTT ({po.activeStaff.length} Làm việc • {po.offStaff.length} Nghỉ OFF)
                      </span>
                      {po.pickupSpecialists && po.pickupSpecialists.length > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300">
                          📦 {po.pickupSpecialists.length} NV Chuyên lấy hàng
                        </span>
                      )}
                      {po.alertCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200 border border-amber-300">
                          ⚠️ {po.alertCount} NV cần hỗ trợ
                        </span>
                      )}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3">
                  <div className="text-right text-xs">
                    <span className="font-semibold text-orange-600 dark:text-orange-400">
                      Volume BC: <strong>{po.totalVolume.toLocaleString('vi-VN')} đơn</strong> &bull; %GTC BC: <strong>{po.bcGtcRate.toFixed(2)}%</strong>
                    </span>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Đơn Bưu tá: {po.totalSldGan.toLocaleString('vi-VN')} &bull; GTC Bưu tá: {po.totalSldGtc.toLocaleString('vi-VN')} ({po.gtcRate.toFixed(2)}%) &bull; Tồn ca BT: {po.totalTonDong.toLocaleString('vi-VN')}
                    </div>
                  </div>

                  {/* Nút tác vụ nhanh riêng bưu cục này (tự động ẩn khi xuất ảnh) */}
                  <div className="flex items-center gap-1.5 shrink-0" data-no-capture="true">
                    {!isStaff && (
                      <button
                        type="button"
                        onClick={() => handleSendSinglePoToTelegram(po)}
                        disabled={sendingSinglePo === po.buuCuc}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
                        title={`Gửi riêng tấm ảnh bưu cục ${po.buuCuc} qua Telegram Bot`}
                      >
                        <Send className="w-3 h-3" />
                        <span>{sendingSinglePo === po.buuCuc ? 'Đang gửi...' : 'Gửi Bot'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadSinglePoImage(po)}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
                      title={`Tải ảnh bưu cục ${po.buuCuc} về máy (.PNG)`}
                    >
                      <Camera className="w-3 h-3" />
                      <span className="hidden md:inline">Tải ảnh</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* BẢNG CHI TIẾT NHÂN VIÊN HOẠT ĐỘNG (ĐI GIAO TRONG NGÀY) */}
              {statusFilter !== 'off_only' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100/95 dark:bg-slate-800 backdrop-blur-xs text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10 shadow-2xs">
                      <tr>
                        <th className="py-2.5 px-2 text-center w-[5%] min-w-[45px] whitespace-normal break-words leading-tight align-middle">STT</th>
                        <th className="py-2.5 px-3 text-center w-[9%] min-w-[75px] whitespace-normal break-words leading-tight align-middle">Mã NV</th>
                        <th className="py-2.5 px-4 text-center w-[24%] min-w-[170px] whitespace-normal break-words leading-tight align-middle">Họ Tên</th>
                        <th className="py-2.5 px-3 text-center w-[11%] min-w-[90px] whitespace-normal break-words leading-tight align-middle">Tổng Đơn</th>
                        <th className="py-2.5 px-3 text-center w-[12%] min-w-[100px] whitespace-normal break-words leading-tight align-middle">Tổng Đơn GTC</th>
                        <th className="py-2.5 px-3 text-center w-[11%] min-w-[90px] whitespace-normal break-words leading-tight align-middle">% GTC</th>
                        <th className="py-2.5 px-3 text-center w-[9%] min-w-[75px] whitespace-normal break-words leading-tight align-middle">Leadtime</th>
                        <th className="py-2.5 px-3 text-center w-[10%] min-w-[100px] whitespace-normal break-words leading-tight align-middle">Chuyến Đi</th>
                        <th className="py-2.5 px-3 text-center w-[9%] min-w-[75px] whitespace-normal break-words leading-tight align-middle">Tồn Đọng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-750">
                      {finalActiveStaff.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-6 text-center text-slate-400 italic text-sm">
                            Không có nhân viên phát sinh đơn giao theo điều kiện lọc này trong ngày {selectedDate}.
                          </td>
                        </tr>
                      ) : (
                        finalActiveStaff.map((nv, index) => {
                          const isShift2 = (nv.chuyenDi || 1) >= 2;
                          return (
                            <tr 
                              key={nv.maNV}
                              className={`transition-colors select-none ${
                                nv.isHighlighted
                                  ? (nv.isLowAssigned && nv.isLowGtc
                                      ? 'bg-rose-50/80 hover:bg-rose-100/70 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 border-l-4 border-rose-500'
                                      : 'bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 border-l-4 border-amber-500')
                                  : 'hover:bg-orange-50/30 dark:hover:bg-slate-750'
                              }`}
                            >
                              {/* 0. STT */}
                              <td className="py-2.5 px-2 font-mono text-xs font-bold text-slate-500 dark:text-slate-400 text-center whitespace-nowrap align-middle">
                                {index + 1}
                              </td>

                              {/* 1. Mã NV */}
                              <td className="py-2.5 px-3 font-mono text-xs font-bold text-slate-600 dark:text-slate-400 text-center whitespace-nowrap align-middle">
                                {nv.maNV}
                              </td>

                              {/* 2. Họ Tên */}
                              <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-slate-100 text-sm text-left whitespace-nowrap align-middle">
                                <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
                                  <span>{nv.tenNV}</span>
                                  {nv.isLowAssigned && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border border-amber-300 shadow-2xs whitespace-nowrap">
                                      ⚠️ &lt;30 gán ({nv.tongDon})
                                    </span>
                                  )}
                                  {nv.isLowGtc && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200 border border-rose-300 shadow-2xs whitespace-nowrap">
                                      ⚠️ &lt;20 GTC ({nv.tongDonGTC})
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* 3. Tổng Đơn */}
                              <td className="py-2.5 px-3 text-center font-black text-sm md:text-base whitespace-nowrap align-middle">
                                <span className={nv.isLowAssigned ? 'text-amber-700 dark:text-amber-400 font-black' : 'text-slate-800 dark:text-slate-100'}>
                                  {nv.tongDon.toLocaleString('vi-VN')}
                                </span>
                              </td>

                              {/* 4. Tổng Đơn GTC */}
                              <td className="py-2.5 px-3 text-center font-black text-sm md:text-base whitespace-nowrap align-middle">
                                <span className={nv.isLowGtc ? 'text-rose-600 dark:text-rose-400 font-black' : 'text-emerald-600 dark:text-emerald-400'}>
                                  {nv.tongDonGTC.toLocaleString('vi-VN')}
                                </span>
                              </td>

                              {/* 5. % GTC */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                                <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-black whitespace-nowrap ${
                                  nv.gtcRate < 65 
                                    ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' 
                                    : nv.gtcRate < 75 
                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' 
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                }`}>
                                  {safeFormatPercent(nv.gtcRate, 1)}
                                </span>
                              </td>

                              {/* 6. Leadtime */}
                              <td className="py-2.5 px-3 text-center font-bold text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                                {nv.leadtime ? safeToFixed(nv.leadtime, 1) : '0.0'}
                              </td>

                              {/* 7. Chuyến Đi (Có giao ca 2 vs Chỉ giao 1 ca) */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                                {isShift2 ? (
                                  <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-black bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shadow-2xs whitespace-nowrap">
                                    có giao ca 2 {nv.chuyenDi && nv.chuyenDi > 2 ? `(${nv.chuyenDi}C)` : ''}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-750 dark:text-slate-400 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                    Chỉ giao 1 ca
                                  </span>
                                )}
                              </td>

                              {/* 8. Tồn Đọng */}
                              <td className="py-2.5 px-3 text-center font-black text-sm md:text-base text-rose-600 dark:text-rose-400 whitespace-nowrap align-middle">
                                {nv.tonDong || 0}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>

                    {/* Hàng Tổng Cộng Bưu Cục */}
                    {finalActiveStaff.length > 0 && (
                      <tfoot className="bg-slate-50/95 dark:bg-slate-750/95 backdrop-blur-xs font-bold border-t border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white shadow-2xs">
                        <tr>
                          <td colSpan={3} className="py-3 px-4 text-left font-black uppercase text-xs text-orange-600 whitespace-nowrap align-middle">
                            Tổng {finalActiveStaff.length} Nhân Viên Làm Việc:
                          </td>
                          <td className="py-3 px-3 text-center font-black text-sm md:text-base whitespace-nowrap align-middle">
                            {finalActiveStaff.reduce((a, b) => a + b.tongDon, 0).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-3 text-center font-black text-sm md:text-base text-emerald-600 whitespace-nowrap align-middle">
                            {finalActiveStaff.reduce((a, b) => a + b.tongDonGTC, 0).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-3 text-center font-black whitespace-nowrap align-middle">
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-650 text-xs font-black whitespace-nowrap">
                              {finalActiveStaff.reduce((a, b) => a + b.tongDon, 0) > 0
                                ? safeFormatPercent(
                                    (finalActiveStaff.reduce((a, b) => a + b.tongDonGTC, 0) /
                                      finalActiveStaff.reduce((a, b) => a + b.tongDon, 0)) *
                                    100,
                                    1
                                  )
                                : '0%'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-xs text-slate-400 whitespace-nowrap align-middle">
                            -
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 whitespace-nowrap">
                              {finalActiveStaff.filter(r => (r.chuyenDi || 1) >= 2).length} NV ca 2
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-black text-sm md:text-base text-rose-600 whitespace-nowrap align-middle">
                            {finalActiveStaff.reduce((a, b) => a + b.tonDong, 0).toLocaleString('vi-VN')}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}

              {/* =========================================================================
                  ĐẶC BIỆT BƯU CỤC (LAN) RẠCH KIẾN: NHÂN VIÊN CHUYÊN LẤY HÀNG
                  Võ Hoàng Phúc (3178591) và Lương Tuấn Minh (3178527)
                  Chỉ lấy hàng, không giao hàng -> Tách riêng biệt, hoàn toàn loại khỏi nhóm OFF
                  ========================================================================= */}
              {filteredPickupSpecialists.length > 0 && (
                <div className="p-3.5 bg-blue-50/70 dark:bg-blue-950/20 border-t border-blue-200 dark:border-blue-900/60">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 mb-2 border-b border-blue-200/80 dark:border-blue-800/80">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                      <h4 className="text-xs font-black text-blue-900 dark:text-blue-300 uppercase tracking-wide flex items-center gap-2">
                        <span>Nhân Viên OFF (Nghỉ Lấy Ngày {selectedDate})</span>
                        <span className="px-2 py-0.2 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 border border-blue-300 dark:border-blue-700">
                          {filteredPickupSpecialists.length} NV
                        </span>
                      </h4>
                    </div>
                    <span className="text-[11px] text-blue-700 dark:text-blue-300 font-medium">
                      Chuyên lấy hàng đối tác/shop &bull; Đối chiếu Task Hoa Hồng Ngày &bull; Tháng {currentMonthKey}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800 shadow-2xs">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-blue-50/95 dark:bg-blue-950/80 backdrop-blur-xs text-blue-900 dark:text-blue-200 font-bold border-b border-blue-100 dark:border-blue-800 sticky top-0 z-10 shadow-2xs">
                        <tr>
                          <th className="py-2.5 px-2 text-center w-[5%] min-w-[45px] whitespace-normal break-words leading-tight align-middle">STT</th>
                          <th className="py-2.5 px-3 text-center w-[10%] min-w-[75px] whitespace-normal break-words leading-tight align-middle">Mã NV</th>
                          <th className="py-2.5 px-4 text-center w-[22%] min-w-[160px] whitespace-normal break-words leading-tight align-middle">Họ &amp; Tên</th>
                          <th className="py-2.5 px-3 text-center w-[12%] min-w-[90px] whitespace-normal break-words leading-tight align-middle">Loại Hợp Đồng</th>
                          <th className="py-2.5 px-3 text-center w-[15%] min-w-[110px] whitespace-normal break-words leading-tight align-middle">Trạng Thái Làm Việc</th>
                          <th className="py-2.5 px-3 text-center w-[18%] min-w-[130px] whitespace-normal break-words leading-tight align-middle">Chức Năng Vận Hành</th>
                          <th className="py-2.5 px-3 text-center w-[18%] min-w-[130px] whitespace-normal break-words leading-tight align-middle">Nhiệm Vụ Thực Tế</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-50 dark:divide-blue-900/30">
                        {filteredPickupSpecialists.map((sp, index) => (
                          <tr key={sp.maNV} className="hover:bg-blue-50/40 transition-colors">
                            {/* 0. STT */}
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap align-middle">
                              {index + 1}
                            </td>
                            {/* 1. Mã NV */}
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap align-middle">
                              {sp.maNV}
                            </td>
                            <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap align-middle">
                              <span className="whitespace-nowrap">{sp.tenNV}</span>
                              {sp.nhomThamNien && (
                                <span className="ml-1.5 px-1.5 py-0.2 text-[9px] rounded bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 font-semibold whitespace-nowrap">
                                  {sp.nhomThamNien}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                              {sp.loaiHD}
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                              {sp.isOff ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 whitespace-nowrap">
                                  OFF ngày
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 whitespace-nowrap">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  Bình thường
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 whitespace-nowrap">
                                📦 Chuyên Lấy Hàng
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center text-slate-600 dark:text-slate-400 font-medium align-middle">
                              Chỉ phụ trách lấy hàng, không phát sinh đơn giao
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* =========================================================================
                  CUỐI BẢNG: DANH SÁCH NHÂN VIÊN OFF (NGHỈ GIAO TRONG NGÀY GẦN NHẤT)
                  ĐỐI CHIẾU THỜI GIAN THỰC VỚI TASK NHÂN SỰ
                  CHỈ TÍNH NHÂN VIÊN ĐÃ NHẬN VIỆC - LOẠI TRỪ TÂN BINH CHƯA ĐẾN NGÀY VÀO LÀM
                  ========================================================================= */}
              <div className="p-3.5 bg-slate-50/90 dark:bg-slate-750/70 border-t border-slate-200 dark:border-slate-700">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 mb-2 border-b border-slate-200/80 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                    <h4 className="text-xs font-black text-rose-700 dark:text-rose-400 uppercase tracking-wide flex items-center gap-2">
                      <span>Nhân Viên OFF (Nghỉ Giao Ngày {selectedDate})</span>
                      <span className="px-2 py-0.2 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                        {finalOffStaff.length} Bưu tá
                      </span>
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Đã đối chiếu <strong>Task Nhân Sự (Realtime)</strong> &bull; Không phát sinh đơn giao hoặc đơn lấy &bull; Loại trừ nhân sự đã nghỉ việc hoàn toàn &bull; Tháng <strong>{currentMonthKey}</strong>
                  </span>
                </div>

                {finalOffStaff.length === 0 ? (
                  <div className="py-3 text-center text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>
                      Toàn bộ {po.deliveryStaffCount || po.activeRosterCount} NVPTTT giao hàng thực tế ngày {selectedDate} của bưu cục {po.buuCuc} đều đi làm và phát sinh gán/giao đầy đủ.
                      {po.pickupSpecialists && po.pickupSpecialists.length > 0 && ` (${po.pickupSpecialists.length} nhân viên chuyên lấy hàng làm việc bình thường)`}
                    </span>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-2xs">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-rose-50/95 dark:bg-slate-850 backdrop-blur-xs text-rose-900 dark:text-rose-200 font-bold border-b border-rose-200 dark:border-slate-700 sticky top-0 z-10 shadow-2xs">
                        <tr>
                          <th className="py-2.5 px-2 text-center w-[5%] min-w-[45px] whitespace-normal break-words leading-tight align-middle">STT</th>
                          <th className="py-2.5 px-3 text-center w-[9%] min-w-[75px] whitespace-normal break-words leading-tight align-middle">Mã NV</th>
                          <th className="py-2.5 px-4 text-center w-[24%] min-w-[170px] whitespace-normal break-words leading-tight align-middle">Họ &amp; Tên</th>
                          <th className="py-2.5 px-3 text-center w-[11%] min-w-[85px] whitespace-normal break-words leading-tight align-middle">Hợp Đồng</th>
                          <th className="py-2.5 px-3 text-center w-[14%] min-w-[110px] whitespace-normal break-words leading-tight align-middle">Trạng Thái Ngày</th>
                          <th className="py-2.5 px-3 text-center w-[14%] min-w-[115px] whitespace-normal break-words leading-tight align-middle">Số Ngày Đã Nghỉ Trong Tháng</th>
                          <th className="py-2.5 px-3 text-center w-[11%] min-w-[95px] whitespace-normal break-words leading-tight align-middle">Số Ngày Đã Đi Làm</th>
                          <th className="py-2.5 px-3 text-center w-[12%] min-w-[105px] whitespace-normal break-words leading-tight align-middle">Đánh Giá Chuyên Cần</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-750">
                        {finalOffStaff.map((off, index) => {
                          const isFrequentOff = off.offDaysInMonth >= 4;

                          return (
                            <tr key={off.maNV} className="hover:bg-rose-50/30 dark:hover:bg-slate-750 transition-colors">
                              {/* 0. STT */}
                              <td className="py-2.5 px-2 font-mono text-xs font-bold text-slate-500 text-center whitespace-nowrap align-middle">
                                {index + 1}
                              </td>

                              {/* 1. Mã NV */}
                              <td className="py-2.5 px-3 font-mono text-xs font-bold text-slate-500 text-center whitespace-nowrap align-middle">
                                {off.maNV}
                              </td>

                              {/* 2. Họ Tên */}
                              <td className="py-2.5 px-4 font-bold text-slate-800 dark:text-slate-100 text-sm text-left whitespace-nowrap align-middle">
                                <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
                                  <span>{off.tenNV}</span>
                                  {off.nhomThamNien && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-750 dark:text-slate-300 whitespace-nowrap">
                                      {off.nhomThamNien.split(':')[0]}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* 3. Hợp Đồng */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  off.loaiHD === 'HĐLĐ'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}>
                                  {off.loaiHD || 'HĐLĐ'}
                                </span>
                              </td>

                              {/* 4. Trạng Thái Ngày */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 whitespace-nowrap">
                                  <UserX className="w-3 h-3" />
                                  <span>OFF (Không đơn giao/lấy)</span>
                                </span>
                              </td>

                              {/* 5. Số Ngày Nghỉ Trong Tháng */}
                              <td className="py-2.5 px-3 text-center font-black whitespace-nowrap align-middle">
                                <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-black whitespace-nowrap ${
                                  isFrequentOff
                                    ? 'bg-rose-600 text-white shadow-2xs'
                                    : off.offDaysInMonth > 0
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                                    : 'bg-slate-100 text-slate-700'
                                }`}>
                                  {off.offDaysInMonth} ngày nghỉ
                                </span>
                              </td>

                              {/* 6. Số Ngày Đã Đi Làm */}
                              <td className="py-2.5 px-3 text-center font-bold text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                                {off.workedDaysInMonth} / {off.expectedWorkDays || totalMonthDaysSoFar} ngày
                              </td>

                              {/* 7. Đánh Giá Chuyên Cần */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap align-middle">
                                <span className={`text-[11px] font-bold whitespace-nowrap ${
                                  isFrequentOff 
                                    ? 'text-rose-600 dark:text-rose-400' 
                                    : off.offDaysInMonth > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500'
                                }`}>
                                  {isFrequentOff 
                                    ? '⚠️ Nghỉ nhiều trong tháng (≥ 4 ngày)' 
                                    : off.offDaysInMonth > 0
                                    ? 'Nghỉ luân phiên / phép'
                                    : 'Mới nghỉ hôm nay'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* =========================================================================
          MODAL GỬI BÁO CÁO HÌNH ẢNH QUA TELEGRAM BOT (MỖI BƯU CỤC 1 TẤM ẢNH)
          ========================================================================= */}
      {showTelegramModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in">
          <div className="bg-white dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-gradient-to-r from-sky-50 via-slate-50 to-white dark:from-slate-800 dark:to-slate-850 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-xs">
                  <Send className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    <span>Gửi Báo Cáo Hình Ảnh Qua Telegram Bot</span>
                    <span className="px-2 py-0.2 text-[10px] font-bold rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                      Mỗi BC 1 Tấm Ảnh
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Chụp toàn bộ danh sách nhân viên &amp; NV OFF của từng bưu cục thành hình ảnh chất lượng cao gửi về Telegram
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!isBatchSending) setShowTelegramModal(false);
                }}
                disabled={isBatchSending}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-750 transition-all cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Card Thông tin Bot & Người nhận */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Bot: <span className="text-sky-600 font-extrabold">BC vận hành ngày</span> (@BaocaoGTCtheoBC_bot)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTestBot}
                      disabled={botTestStatus?.testing}
                      className="px-2 py-1 rounded-md text-[11px] font-bold bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition-all cursor-pointer inline-flex items-center gap-1"
                    >
                      {botTestStatus?.testing ? (
                        <>
                          <RefreshCw className="w-3 h-3 animate-spin text-sky-500" />
                          <span>Đang kiểm tra...</span>
                        </>
                      ) : (
                        <span>Kiểm tra kết nối</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowConfigSettings(!showConfigSettings)}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
                      title="Chỉnh sửa Token hoặc ID Chat"
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
                  <span>Người nhận (Chat ID): <strong className="font-mono text-slate-800 dark:text-slate-200">{telegramConfig.chatId}</strong> (3166018 - Huy Nguyễn - AM)</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    Sẵn sàng gửi
                  </span>
                </div>

                {botTestStatus?.message && (
                  <div className={`p-2 rounded-lg text-[11px] font-medium ${
                    botTestStatus.ok ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  }`}>
                    {botTestStatus.message}
                  </div>
                )}

                {/* Form chỉnh sửa cấu hình mở rộng nếu cần */}
                {showConfigSettings && (
                  <div className="pt-2 mt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5 uppercase">Bot Token:</label>
                      <input
                        type="text"
                        value={telegramConfig.botToken || ''}
                        onChange={e => {
                          const next = { ...telegramConfig, botToken: e.target.value.trim() };
                          setTelegramConfig(next);
                          saveStoredTelegramConfig(next);
                        }}
                        className="w-full px-2 py-1 font-mono text-[11px] bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-md focus:outline-none focus:ring-1 focus:ring-sky-500"
                        placeholder="Quản lý an toàn trên Server (hoặc nhập mã tạm thời)..."
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5 uppercase">Chat ID / Group ID:</label>
                      <input
                        type="text"
                        value={telegramConfig.chatId}
                        onChange={e => {
                          const next = { ...telegramConfig, chatId: e.target.value.trim() };
                          setTelegramConfig(next);
                          saveStoredTelegramConfig(next);
                        }}
                        className="w-full px-2 py-1 font-mono text-[11px] bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-md focus:outline-none focus:ring-1 focus:ring-sky-500"
                        placeholder="Nhập ID người nhận..."
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Phạm vi gửi ảnh */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Chọn phạm vi bưu cục gửi báo cáo:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center gap-2.5 ${
                    sendScope === 'all'
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30 ring-1 ring-sky-400'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}>
                    <input
                      type="radio"
                      name="sendScope"
                      checked={sendScope === 'all'}
                      onChange={() => setSendScope('all')}
                      className="text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Toàn bộ 7 bưu cục quản lý</div>
                      <div className="text-[11px] text-slate-500">Mỗi bưu cục là 1 tấm ảnh riêng biệt ({postOfficeReportData.length} ảnh)</div>
                    </div>
                  </label>

                  <label className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center gap-2.5 ${
                    sendScope === 'selected'
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30 ring-1 ring-sky-400'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}>
                    <input
                      type="radio"
                      name="sendScope"
                      checked={sendScope === 'selected'}
                      onChange={() => setSendScope('selected')}
                      className="text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Chỉ bưu cục đang lọc</div>
                      <div className="text-[11px] text-slate-500">
                        {selectedBuuCuc === 'all' ? `Tất cả bưu cục trên màn hình (${displayedPostOffices.length} ảnh)` : `${selectedBuuCuc} (1 ảnh)`}
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Danh sách các bưu cục sẽ được xuất ảnh */}
              <div>
                <div className="flex items-center justify-between font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span>Tiến trình từng bưu cục:</span>
                  <span className="text-[11px] text-slate-500">
                    Ngày: <strong>{selectedDate}</strong>
                  </span>
                </div>

                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {(sendScope === 'all' ? postOfficeReportData : displayedPostOffices).map((po, idx) => {
                    const log = batchProgress.logs.find(l => l.po === po.buuCuc);
                    const status = log?.status || 'pending';

                    return (
                      <div
                        key={po.buuCuc}
                        className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center justify-center font-bold text-[10px]">
                            {idx + 1}
                          </span>
                          <div>
                            <span className="font-bold text-slate-800 dark:text-slate-200">{po.buuCuc}</span>
                            <span className="text-[10px] text-slate-400 ml-1.5">
                              ({po.totalMembers} NV &bull; Vol BC: {po.totalVolume.toLocaleString('vi-VN')} đơn [{po.bcGtcRate.toFixed(1)}% GTC BC] &bull; GTC BT: {po.gtcRate.toFixed(1)}%)
                            </span>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div>
                          {status === 'pending' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              Chờ xử lý
                            </span>
                          )}
                          {status === 'capturing' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 animate-pulse">
                              <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                              <span>Đang chụp ảnh...</span>
                            </span>
                          )}
                          {status === 'sending' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse">
                              <Send className="w-2.5 h-2.5" />
                              <span>Đang gửi Telegram...</span>
                            </span>
                          )}
                          {status === 'success' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>Đã gửi thành công</span>
                            </span>
                          )}
                          {status === 'error' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300" title={log?.message}>
                              <X className="w-3 h-3 text-rose-600" />
                              <span>{log?.message || 'Lỗi gửi'}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Progress bar khi đang gửi */}
              {(isBatchSending || isBatchDownloading) && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-sky-600">
                    <span>{isBatchSending ? 'Đang gửi ảnh qua Telegram...' : 'Đang tải ảnh về máy...'}</span>
                    <span>{batchProgress.current} / {batchProgress.total}</span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-sky-600 h-full transition-all duration-300"
                      style={{ width: `${batchProgress.total > 0 ? (batchProgress.current / batchProgress.total) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowTelegramModal(false)}
                disabled={isBatchSending || isBatchDownloading}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold transition-all cursor-pointer disabled:opacity-40"
              >
                Đóng
              </button>

              <div className="flex items-center gap-2">
                {/* Nút Tải về máy */}
                <button
                  type="button"
                  onClick={handleStartBatchDownload}
                  disabled={isBatchSending || isBatchDownloading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-650 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                  title="Tải tất cả các tấm ảnh bưu cục về máy tính"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Tải tất cả ảnh (.PNG)</span>
                </button>

                {/* Nút Gửi Telegram */}
                <button
                  type="button"
                  onClick={handleStartBatchSend}
                  disabled={isBatchSending || isBatchDownloading}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-black transition-all shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isBatchSending ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang gửi ảnh...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>🚀 Bắt Đầu Gửi Ảnh Qua Bot</span>
                    </>
                  )}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* =========================================================================
          TOAST THÔNG BÁO TRẠNG THÁI GỬI / TẢI ẢNH
          ========================================================================= */}
      {toastMessage && (
        <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border flex items-center gap-2.5 text-xs font-bold transition-all duration-300 ${
          toastMessage.type === 'success'
            ? 'bg-emerald-600 text-white border-emerald-400'
            : toastMessage.type === 'error'
            ? 'bg-rose-600 text-white border-rose-400'
            : 'bg-slate-900 text-white border-slate-700'
        }`}>
          {toastMessage.type === 'success' && <Check className="w-4 h-4 text-emerald-200 shrink-0" />}
          {toastMessage.type === 'error' && <AlertTriangle className="w-4 h-4 text-rose-200 shrink-0" />}
          {toastMessage.type === 'info' && <RefreshCw className="w-4 h-4 text-sky-200 animate-spin shrink-0" />}
          <span>{toastMessage.text}</span>
          <button 
            type="button" 
            onClick={() => setToastMessage(null)}
            className="ml-2 text-white/70 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};

export default React.memo(BaoCaoGtcBcTab);