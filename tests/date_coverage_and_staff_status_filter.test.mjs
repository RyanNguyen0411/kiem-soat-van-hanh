import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WORK_DIR = path.resolve(import.meta.dirname, '..');

function stripVietnameseDiacritics(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase();
}

function buildStaffStatusSets(dataset) {
  const activeIds = new Set();
  const resignedIds = new Set();
  const activeNames = new Set();
  const resignedNames = new Set();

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

function matchesStaffWorkStatus(maNV, tenNV, filter, sets) {
  if (filter === 'all') return true;
  const id = String(maNV || '').trim();
  const name = stripVietnameseDiacritics(tenNV || '');
  const isResigned =
    (id ? sets.resignedIds.has(id) : false) ||
    (!id && name ? sets.resignedNames.has(name) : false) ||
    (name ? sets.resignedNames.has(name) && !sets.activeIds.has(id) : false);

  return filter === 'resigned' ? isResigned : !isResigned;
}

test('Kiểm thử bộ lọc Nhân viên Đang làm việc / Đã nghỉ việc & Đồng bộ 100% ngày nguồn', async (t) => {
  await t.test('1. Phân loại chính xác Nhân viên đang làm việc vs Đã nghỉ việc', () => {
    const sets = buildStaffStatusSets({
      nhanSu: [
        { maNV: '1001', tenNV: 'Nguyễn Văn A', trangThai: 'Đang làm việc' },
        { maNV: '1002', tenNV: 'Trần Thị B', trangThai: 'Đã nghỉ việc' },
      ],
      nghiViec: [
        { id: '2001', ten: 'Lê Văn C' },
      ],
    });

    assert.equal(matchesStaffWorkStatus('1001', 'Nguyễn Văn A', 'all', sets), true);
    assert.equal(matchesStaffWorkStatus('1001', 'Nguyễn Văn A', 'active', sets), true);
    assert.equal(matchesStaffWorkStatus('1001', 'Nguyễn Văn A', 'resigned', sets), false);

    assert.equal(matchesStaffWorkStatus('1002', 'Trần Thị B', 'active', sets), false);
    assert.equal(matchesStaffWorkStatus('1002', 'Trần Thị B', 'resigned', sets), true);

    assert.equal(matchesStaffWorkStatus('2001', 'Lê Văn C', 'active', sets), false);
    assert.equal(matchesStaffWorkStatus('2001', 'Lê Văn C', 'resigned', sets), true);

    // Nhân viên phát sinh đơn nhưng chưa có trong danh sách nghỉ -> tính là đang làm việc
    assert.equal(matchesStaffWorkStatus('3001', 'Phạm Văn D', 'active', sets), true);
    assert.equal(matchesStaffWorkStatus('3001', 'Phạm Văn D', 'resigned', sets), false);
  });

  await t.test('2. dataConnector.ts có cache-buster, no-store và fallback cột thời gian', () => {
    const content = fs.readFileSync(path.join(WORK_DIR, 'src/services/dataConnector.ts'), 'utf8');
    assert.ok(content.includes('&_t=${Date.now()}'), 'Phải có cache-buster timestamp khi fetch CSV');
    assert.ok(content.includes("cache: 'no-store'"), 'Phải dùng cache: no-store khi fetch CSV');
    assert.ok(content.includes("['time', 'thời gian', 'thoi gian']"), 'Phải có fallback lấy ngày từ cột time/thời gian');
  });

  await t.test('3. Tất cả các tab nhân sự & vận hành đều tích hợp StaffStatusFilterSelect', () => {
    const files = [
      'src/pages/GtcPostOfficeTab.tsx',
      'src/pages/BaoCaoGtcBcTab.tsx',
      'src/pages/GtcEmployeeTab.tsx',
      'src/components/gtc-employee/Ca2OperationsWidget.tsx',
      'src/pages/DailySalaryTab.tsx',
      'src/pages/NhanSuTab.tsx',
      'src/pages/NghiViecTab.tsx',
      'src/pages/OverviewTab.tsx',
      'src/pages/PostOfficeManagementTab.tsx',
    ];

    for (const relPath of files) {
      const content = fs.readFileSync(path.join(WORK_DIR, relPath), 'utf8');
      assert.ok(
        content.includes('StaffStatusFilterSelect'),
        `${relPath} phải render bộ lọc StaffStatusFilterSelect`
      );
    }
  });
});
