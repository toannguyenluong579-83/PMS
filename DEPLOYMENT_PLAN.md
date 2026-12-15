# Kế hoạch Triển khai Chính thức (Production Deployment) — PMS

**Quy mô mục tiêu:** 5–10 dự án, 10–30 người dùng đồng thời  
**Kiến trúc:** React + Vite PWA (Frontend) | Express + Node.js (`server.ts`) (Backend API & E2EE Sync Relay) | Thư mục dữ liệu tập trung `PMS_DATA_DIR` (mã hóa AES-256-GCM) + Google Drive AppData (Sao lưu phụ trợ)

---

## 1. Cấu trúc Môi trường Riêng biệt (Development / Testing / Production)

| Thành phần | Development (`dev`) | Testing / Staging (`test`) | Production (`prod`) |
| :--- | :--- | :--- | :--- |
| **Lệnh chạy** | `npm run dev` (`NODE_ENV=development`) | `NODE_ENV=production PORT=3099` | `npm run build && npm start` (`NODE_ENV=production`) |
| **Cơ sở dữ liệu / Lưu trữ** | `./.pms-data` | Thư mục tách biệt (vd: `./.pms-data-test`) | Persistent Disk gắn ngoài (vd: `/var/data/pms-prod`) |
| **Tên miền & Giao thức** | `http://localhost:3000` | `https://staging-pms.tenmien.vn` | `https://pms.tenmien.vn` (HTTPS bắt buộc) |
| **Secrets & API Key** | `.env` cục bộ (không commit Git) | Biến môi trường riêng trên Staging | Secret Manager / Env trên Production |

### Biến môi trường cần cấu hình (tham khảo [.env.example](file:///.env.example))
- `NODE_ENV=production`
- `PORT=3000`
- `APP_URL=https://pms.tenmien.vn`
- `PMS_DATA_DIR=/var/data/pms-prod` (Persistent Volume)
- `PMS_MAX_CHANNEL_MB=500`
- `PMS_SESSION_SECRET=<chuỗi-ngẫu-nhiên-tối-thiểu-32-ký-tự>`
- `CORS_ALLOWED_ORIGINS=https://pms.tenmien.vn`
- `PMS_API_RATE_LIMIT_MAX=300` (req/phút/IP)
- `PMS_AUTH_RATE_LIMIT_MAX=60` (req/phút/IP cho `/api/auth/session`)
- `GEMINI_API_KEY=<key-riêng-môi-trường-prod>`

> **Nguyên tắc bảo mật:** Tuyệt đối không đưa `.env`, `PMS_SESSION_SECRET`, hay `GEMINI_API_KEY` vào mã nguồn hoặc GitHub (`.gitignore` đã chặn `.env*` và `.pms-data/`).

---

## 2. Bảo mật, Phân quyền, Giám sát & Sao lưu đã tích hợp

1. **Bảo mật kết nối & Reverse Proxy (HTTPS + Tên miền riêng):**
   - Triển khai sau **Nginx / Caddy / Cloudflare** cấp chứng chỉ SSL/TLS (Let's Encrypt) tự động gia hạn, chuyển hướng toàn bộ HTTP -> HTTPS (`301`).
   - `server.ts` bật `app.set('trust proxy', 1)` và tự động phát `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`.
   - Bật CORS chặt theo `APP_URL` và `CORS_ALLOWED_ORIGINS`.
2. **Xác thực, Phiên, Phân quyền & Nhật ký thao tác:**
   - Mật khẩu băm PBKDF2-HMAC-SHA256; token phiên ký HMAC-SHA256 (`POST /api/auth/session`).
   - Phân quyền theo 5 vai trò (`I`, `D`, `G`, `E`, `K`) và theo từng dự án/thư mục tài liệu (Xem, Tạo, Sửa, Duyệt, Xóa).
   - Nhật ký truy cập (`accessLogs`) và kiểm toán (`auditLogs`) ghi nhận đầy đủ người thực hiện, vai trò, thời gian và mã dự án (`projectCode`).
3. **Giới hạn truy cập API (Rate Limiting) & Giám sát hiệu năng:**
   - Giới hạn tốc độ toàn cục `/api/*` (`PMS_API_RATE_LIMIT_MAX`, mặc định 300 req/phút/IP) và `/api/auth/session` (`PMS_AUTH_RATE_LIMIT_MAX`, mặc định 60 req/phút/IP) + `/api/ai/*` (30 req/phút/IP).
   - Endpoint `/api/health` trả về `uptimeSeconds`, `memoryRssMb`, `telemetry.requestsTotal`, `telemetry.errors5xx`, `telemetry.slowRequestsOver1s`, `telemetry.avgResponseMs`.
   - Log cảnh báo tức thời `[PMS-ALERT-5XX]` khi có lỗi 5xx và `[PMS-PERF-SLOW]` khi request > 1000ms.
   - Kết hợp công cụ giám sát ngoài (UptimeRobot / BetterStack / Grafana) ping `GET /api/health` mỗi 60 giây và gửi cảnh báo Email/Telegram khi lỗi hoặc downtime.
4. **Sao lưu định kỳ & Phục hồi dữ liệu:**
   - Script [scripts/backup_pms.mjs](file:///scripts/backup_pms.mjs):
     - Sao lưu: `node scripts/backup_pms.mjs backup /var/backups/pms`
     - Phục hồi: `node scripts/backup_pms.mjs restore /var/backups/pms/pms-backup-<timestamp>`
   - Khuyến nghị lập lịch cron/Task Scheduler chạy hằng ngày lúc `02:00` sáng, giữ tối thiểu 14–30 bản sao lưu gần nhất, kết hợp đồng bộ Drive AppData của Giám đốc đầu tư.

---

## 3. Kết quả Kiểm thử Tải (30 người dùng đồng thời) & Tệp Word/Excel/PDF

Đã chạy kiểm thử thực tế trên instance production cô lập (cổng `3099`, thư mục dữ liệu tạm riêng, **không chạm dữ liệu thật**):
- **Kịch bản:** 30 người dùng đồng thời đăng nhập lấy token HMAC-SHA256, xác thực phiên, đồng bộ đẩy/kéo dữ liệu dự án mã hóa, và **tải lên + tải xuống + đối chiếu toàn vẹn byte** các tệp **Word (`.docx`), Excel (`.xlsx`), PDF (`.pdf`)**.
- **Kết quả đo thực tế:**
  - Tổng số người dùng đồng thời: **30**
  - Tổng số request API: **182 requests** (hoàn tất trong **325 ms**)
  - Thời gian phản hồi trung bình: **1.1 ms**
  - Số lỗi 5xx: **0** | Số request chậm > 1s: **0**
  - Bộ nhớ RAM tiến trình Node.js: **86 MB**
  - Kiểm thử đơn vị & hồi quy toàn hệ thống: **65/65 test PASS**, TypeScript **0 lỗi**.

---

## 4. Hướng dẫn Triển khai, Cập nhật Phiên bản & Rollback

### A. Triển khai lần đầu (Ubuntu VPS / Cloud VM hoặc Windows Server)
1. Cài đặt Node.js LTS (>= 20.x), sao chép mã nguồn (hoặc `git pull`).
2. Cài đặt thư viện: `npm ci`
3. Tạo file `.env` từ `.env.example` và điền đầy đủ secrets (`PMS_SESSION_SECRET`, `GEMINI_API_KEY`, `APP_URL`, `PMS_DATA_DIR`).
4. Build gói production: `npm run build`
5. Khởi chạy qua PM2 / systemd: `pm2 start "npm start" --name pms-prod`
6. Cấu hình Nginx/Caddy trỏ tên miền `pms.tenmien.vn` (HTTPS) về `127.0.0.1:3000` (hỗ trợ SSE `proxy_buffering off` cho `/api/sync/stream`).

### B. Cập nhật phiên bản mới
1. Chạy sao lưu trước khi nâng cấp: `node scripts/backup_pms.mjs backup`
2. Kéo mã mới: `git pull` -> `npm ci` -> `npm test` -> `npm run build`
3. Khởi động lại không gián đoạn: `pm2 reload pms-prod`
4. Kiểm tra `/api/health` trả về `ok: true`.

### C. Rollback & Phục hồi sự cố
1. Nếu bản mới lỗi: quay lại commit ổn định (`git checkout <tag-cu>`), `npm ci && npm run build && pm2 reload pms-prod`.
2. Nếu dữ liệu lỗi/hỏng: dừng service (`pm2 stop pms-prod`), chạy `node scripts/backup_pms.mjs restore <thu-muc-backup>`, sau đó `pm2 start pms-prod`.

---

## 5. Dự toán Chi phí Dịch vụ Hàng tháng (Tham khảo cho 10–30 người dùng)

| Hạng mục | Cấu hình đề xuất | Chi phí ước tính / tháng |
| :--- | :--- | :--- |
| **Máy chủ VPS / Cloud** (Render Standard / DigitalOcean / VPS VN) | 2 vCPU, 2–4 GB RAM, 40–50 GB SSD (có Snapshot) | ~\$12 – \$24 (~300.000 – 600.000 VNĐ) |
| **Tên miền riêng (`.vn` hoặc `.com`)** | Gia hạn hằng năm chia theo tháng | ~\$1 – \$3 (~25.000 – 75.000 VNĐ) |
| **Chứng chỉ SSL/TLS (HTTPS)** | Let's Encrypt / Cloudflare Free | **0 VNĐ** |
| **Giám sát Uptime & Cảnh báo** | UptimeRobot / BetterStack (gói Free hoặc Basic) | **0 – \$10** (0 – 250.000 VNĐ) |
| **Gemini API (AI phân loại & tìm kiếm)** | Theo lượng token thực tế (5–10 dự án) | ~\$2 – \$10 (~50.000 – 250.000 VNĐ) |
| **Tổng dự kiến** | | **~375.000 – 1.175.000 VNĐ / tháng** |

---

## 6. Điều kiện Bắt buộc Hoàn thành Trước khi Đưa vào Sử dụng Chính thức (Go-Live Gate)

- [ ] Đã gắn **Persistent Disk** cho `PMS_DATA_DIR` và bật lịch sao lưu tự động hằng ngày (`backup_pms.mjs`).
- [ ] Đã cấu hình **HTTPS** với tên miền riêng và kiểm tra cài đặt PWA trên Windows Edge/Chrome + iPhone Safari (Add to Home Screen).
- [ ] Đã thay đổi `PMS_SESSION_SECRET` và `GEMINI_API_KEY` riêng cho môi trường Production (không dùng giá trị mẫu).
- [ ] Tất cả tài khoản nhân sự thật đã được tạo với email riêng, phân quyền đúng dự án và **đổi mật khẩu mặc định `123456@`** ở lần đăng nhập đầu tiên.
- [ ] Đã kết nối hệ thống cảnh báo uptime tới `GET /api/health` và kiểm tra thử quy trình phục hồi từ bản backup.
