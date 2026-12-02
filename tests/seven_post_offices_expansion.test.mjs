import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('KIỂM THỬ MỞ RỘNG TOÀN BỘ DASHBOARD LÊN 7 BƯU CỤC: BỔ SUNG (LAN) TÂN TẬP (23082000) VÀ (LAN) BẾN LỨC (20665000)', async (t) => {
  await t.test('1. normalizationEngine.ts đăng ký và chuẩn hóa chính xác 23082000 - (LAN) Tân Tập & 20665000 - (LAN) Bến Lức', async () => {
    const { lookupPostOffice, OFFICIAL_POST_OFFICES } = await import('../src/utils/normalizationEngine.ts');
    assert.equal(Object.keys(OFFICIAL_POST_OFFICES).length, 7, 'OFFICIAL_POST_OFFICES phải có đủ 7 bưu cục');

    const ttByCode = lookupPostOffice('23082000');
    assert.equal(ttByCode.standardCode, '23082000');
    assert.equal(ttByCode.standardName, '(LAN) Tân Tập');

    const ttByFull = lookupPostOffice('23082000- (LAN) Tân Tập');
    assert.equal(ttByFull.standardCode, '23082000');
    assert.equal(ttByFull.standardName, '(LAN) Tân Tập');

    const blByCode = lookupPostOffice('20665000');
    assert.equal(blByCode.standardCode, '20665000');
    assert.equal(blByCode.standardName, '(LAN) Bến Lức');

    const blByFull = lookupPostOffice('20665000- (LAN) Bến Lức');
    assert.equal(blByFull.standardCode, '20665000');
    assert.equal(blByFull.standardName, '(LAN) Bến Lức');
  });

  await t.test('2. Auth, Audit, Telegram và Gemini Services đã bổ sung đủ 7 bưu cục', () => {
    const files = [
      'src/services/postOfficeAuthService.ts',
      'api/staff-audit.ts',
      'src/services/telegramService.ts',
      'src/services/geminiService.ts',
      'src/services/kpiEngine.ts'
    ];
    for (const file of files) {
      const content = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
      assert.match(content, /\(LAN\) Tân Tập/, `${file} phải có (LAN) Tân Tập`);
      assert.match(content, /\(LAN\) Bến Lức/, `${file} phải có (LAN) Bến Lức`);
    }
  });

  await t.test('3. Toàn bộ Tabs & Widgets dashboard đã cập nhật danh sách 7 bưu cục', () => {
    const uiFiles = [
      'src/pages/OverviewTab.tsx',
      'src/pages/GtcPostOfficeTab.tsx',
      'src/pages/BaoCaoGtcBcTab.tsx',
      'src/pages/GtcEmployeeTab.tsx',
      'src/pages/DailySalaryTab.tsx',
      'src/pages/NghiViecTab.tsx',
      'src/components/gtc-post-office/GtcDailyTrendSection.tsx',
      'src/components/gtc-post-office/GtcDeliveryMatrixWidget.tsx',
      'src/components/nhan-su/NhanSuOperationalAlertsCard.tsx',
      'src/components/common/DataQualityModal.tsx',
      'src/utils/lunarCalendar.ts'
    ];
    for (const file of uiFiles) {
      const content = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
      assert.match(content, /\(LAN\) Tân Tập/, `${file} phải có (LAN) Tân Tập`);
      assert.match(content, /\(LAN\) Bến Lức/, `${file} phải có (LAN) Bến Lức`);
    }
  });
});
