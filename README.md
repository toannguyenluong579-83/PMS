# PMS – Phần mềm Quản trị Đầu tư & Dự án (Chạy trên VS Code)

Gói mã nguồn đầy đủ bao gồm Frontend (React + Vite + Tailwind CSS + PWA) và Backend (Express + kênh đồng bộ thời gian thực E2EE + API AI Gemini).

## Yêu cầu môi trường trên máy tính
- **Node.js `22.6` trở lên** (khuyên dùng **Node.js 22 LTS** để chạy trực tiếp `npm start`, hoặc dùng Node 20 LTS kèm `npm run dev` / `npx tsx server.ts`): https://nodejs.org
- **Visual Studio Code (VS Code)**: https://code.visualstudio.com

## Hướng dẫn mở & chạy bằng VS Code

1. **Giải nén & mở thư mục dự án**
   - Giải nén tệp `pms-du-an-vscode.zip` ra một thư mục trên máy (ví dụ: `C:\Projects\pms-du-an` hoặc `~/Projects/pms-du-an`).
   - Mở **VS Code** → **File → Open Folder...** → chọn đúng thư mục vừa giải nén (thư mục có chứa `package.json`).

2. **Cấu hình biến môi trường (tùy chọn)**
   - Sao chép tệp `.env.example` thành `.env`.
   - Nếu muốn dùng tính năng phân loại & tìm kiếm ngữ cảnh bằng AI Gemini trên máy tính, điền `GEMINI_API_KEY="khóa_của_bạn"` vào tệp `.env`. (Nếu bỏ trống, phần mềm vẫn hoạt động đầy đủ với bộ phân loại và tìm kiếm nội bộ).
   - Có thể tùy chỉnh `PMS_DATA_DIR` (mặc định lưu bền vững tại `.pms-data/`), `PMS_MAX_CHANNEL_MB` (mặc định `500` MB mỗi kênh), `GEMINI_MODEL` và `CORS_ALLOWED_ORIGINS`.
   - Mặc định phần mềm chạy ở cổng `3000`.

3. **Cài đặt thư viện (chỉ cần làm 1 lần đầu)**
   - Mở Terminal trong VS Code (`Ctrl + \`` hoặc **Terminal → New Terminal**) và chạy:
     ```bash
     npm install
     ```

4. **Khởi chạy phần mềm**
   - Trong Terminal VS Code, chạy:
     ```bash
     npm run dev
     ```
   - Hoặc bấm phím **F5** (đã cấu hình sẵn trong `.vscode/launch.json`).
   - Mở trình duyệt và truy cập: **http://localhost:3000**

## Các lệnh hữu ích khác
- `npm run lint` — Kiểm tra kiểu TypeScript (`tsc --noEmit`)
- `npm run build` — Đóng gói bản Production + Service Worker PWA vào thư mục `dist/`
- `NODE_ENV=production npm start` — Chạy bản Production (yêu cầu Node.js >= 22.6)
- `npx tsx --test src/core/*.test.ts` — Chạy toàn bộ bộ kiểm thử đơn vị

## Đồng bộ giữa Máy tính (VS Code) và Điện thoại
- Dữ liệu E2EE và tệp nhị phân mã hóa (tối đa `25 MB/tệp` tài liệu, `10 MB/tệp` đính kèm, hạn mức `500 MB/kênh`) được lưu bền vững tại `.pms-data/` thay vì `/tmp`.
- Nếu mở trên mạng nội bộ hoặc muốn đồng bộ khi đi xa qua Internet, vào mục **Đồng bộ & Drive** trên ứng dụng → nhập **Địa chỉ Web Đám mây (Cloud Sync URL)** (nếu có server online) hoặc mở cùng một địa chỉ Cloud trên cả máy tính và điện thoại, sau đó quét **Mã QR ghép nối** để đồng bộ tức thời với mã hóa AES-256-GCM.
