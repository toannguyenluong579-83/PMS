# Báo cáo kiểm thử Responsive Web App & PWA — PMS

**Tên ứng dụng:** `PMS - Project Management System` (`short_name`: `PMS`)  
**Ngày lập:** 2026-11-21

---

## 1. Cấu hình PWA (Không trùng lặp)

Hệ thống sử dụng cấu hình tập trung duy nhất thông qua `vite-plugin-pwa` trong `vite.config.ts` và thẻ meta trong `index.html` (không tạo `public/manifest.json` hoặc `public/sw.js` thủ công gây xung đột):

- **Manifest (`dist/manifest.webmanifest`):**
  - `name`: `"PMS - Project Management System"`
  - `short_name`: `"PMS"`
  - `display`: `"standalone"`, `orientation`: `"any"`, `lang`: `"vi"`
  - `theme_color`: `"#0b6b63"`, `background_color`: `"#10171d"`
  - `icons`: `/pwa-192x192.png` (192x192, `any`), `/pwa-512x512.png` (512x512, `any`), `/pwa-maskable-512x512.png` (512x512, `maskable`)
- **iOS Safari (Add to Home Screen & Splash Screen) — `index.html`:**
  - `viewport-fit=cover`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `apple-mobile-web-app-title="PMS"`
  - `apple-touch-icon` (`/apple-touch-icon.png`) và `apple-touch-startup-image` (`/pwa-512x512.png`)
  - Hướng dẫn cài đặt riêng cho iOS (`usePWAInstall.ts` phát hiện `isIOS`) và nút cài đặt trên Windows Edge/Chrome (`beforeinstallprompt`).
- **Windows Edge / Chrome:**
  - Hỗ trợ `msapplication-TileColor` (`#0b6b63`), `beforeinstallprompt`, và chế độ cửa sổ độc lập (`standalone`).

---

## 2. Bảo mật Service Worker & Lưu trữ dữ liệu

- **Workbox Service Worker (`dist/sw.js`):**
  - Chỉ precache tài nguyên tĩnh (`js, css, html, ico, png, svg, woff, woff2, ttf`), loại trừ `assets/aistudio/**`.
  - Chặn fallback điều hướng tới API: `navigateFallbackDenylist: [/^\/api\//, /^\/healthz$/, /^\/__/, /^\/oauth/]`.
  - Bắt buộc **`NetworkOnly`** đối với toàn bộ `/api/*`, `/oauth/*` và `/healthz` trong `runtimeCaching` — đảm bảo Service Worker **không bao giờ cache dữ liệu nhạy cảm, token đăng nhập hay API riêng tư**.
- **Lưu trữ dữ liệu nghiệp vụ:**
  - Dữ liệu nghiệp vụ không lưu dạng văn bản thuần chỉ trong `localStorage`; toàn bộ `PMSState` được mã hóa đầu cuối AES-256-GCM trong IndexedDB (`cryptoVault`) kết hợp đồng bộ Server Relay (`/api/sync/push`) và Google Drive AppData.

---

## 3. Kiểm tra Responsive (Windows, Tablet, iPhone)

- **Chống tràn màn hình ngang:** Áp dụng `overflow-x: clip` trên `html, body` và `env(safe-area-inset-*)` trong `src/index.css`; giữ `font-size: 16px` cho input trên `< 768px` để tránh iOS Safari tự phóng to khi nhập liệu.
- **Bảng dữ liệu & Thẻ di động (`md:hidden` / `hidden md:block`):**
  - Bảng danh sách dự án (`DashboardView.tsx`), bảng tiến độ & tài chính & nhân sự (`ProjectView.tsx`), bảng biểu mẫu PL02 (`FormsView.tsx`), nhật ký/rủi ro (`LogsRisksView.tsx`), tài liệu AI (`AIDocumentsView.tsx`), và nhân sự/nhật ký truy cập/kiểm toán (`UsersView.tsx`) đều có giao diện thẻ riêng cho màn hình nhỏ (`< 768px`) và `overflow-x-auto` trên màn hình lớn.

---

## 4. Kết quả kiểm thử kỹ thuật trên Windows

| Hạng mục | Lệnh thực thi | Kết quả |
| :--- | :--- | :--- |
| Kiểm tra TypeScript | `node ./node_modules/typescript/bin/tsc --noEmit` | **0 lỗi** |
| Kiểm thử đơn vị & hồi quy | `node ./node_modules/tsx/dist/cli.mjs --test src/core/*.test.ts` | **65/65 PASS** |
| Build Production & PWA | `npm run build` | **Thành công** (1.21s, sinh `dist/manifest.webmanifest` và `dist/sw.js` với 36 precache entries) |

### Lưu ý nghiệm thu trên môi trường HTTPS thực tế
- Quá trình kiểm thử tại máy Windows đã xác minh build PWA, manifest, Service Worker `NetworkOnly` cho API và kiểm thử tự động thành công.
- Để nghiệm thu cài đặt **Add to Home Screen trên iPhone Safari** và **Install App trên Windows Edge/Chrome** ở môi trường mạng thực tế, cần triển khai gói `dist/` lên tên miền có chứng chỉ **HTTPS hợp lệ** (vì iOS Safari yêu cầu HTTPS bắt buộc để kích hoạt Service Worker và chạy chế độ `standalone`).
