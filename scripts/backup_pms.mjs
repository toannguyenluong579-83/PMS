import fs from 'node:fs';
import path from 'node:path';

/**
 * Sao lưu hoặc phục hồi thư mục dữ liệu tập trung PMS (PMS_DATA_DIR).
 * Cách dùng:
 *   node scripts/backup_pms.mjs backup [targetDir]
 *   node scripts/backup_pms.mjs restore <backupFolder>
 */
const mode = process.argv[2] || 'backup';
const dataDir = path.resolve(process.env.PMS_DATA_DIR || './.pms-data');

if (mode === 'backup') {
  if (!fs.existsSync(dataDir)) {
    console.error(`[BACKUP] Không tìm thấy thư mục dữ liệu nguồn: ${dataDir}`);
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outRoot = path.resolve(process.argv[3] || './backups');
  const destDir = path.join(outRoot, `pms-backup-${stamp}`);
  fs.mkdirSync(destDir, { recursive: true });
  fs.cpSync(dataDir, destDir, { recursive: true });
  console.log(`[BACKUP] Đã sao lưu thành công từ "${dataDir}" sang "${destDir}".`);
} else if (mode === 'restore') {
  const srcBackup = process.argv[3];
  if (!srcBackup || !fs.existsSync(srcBackup)) {
    console.error('[RESTORE] Vui lòng truyền đường dẫn thư mục backup hợp lệ.');
    process.exit(1);
  }
  fs.mkdirSync(dataDir, { recursive: true });
  fs.cpSync(path.resolve(srcBackup), dataDir, { recursive: true, force: true });
  console.log(`[RESTORE] Đã phục hồi dữ liệu từ "${srcBackup}" vào "${dataDir}".`);
} else {
  console.error('Lệnh không hợp lệ. Dùng: backup | restore');
  process.exit(1);
}
