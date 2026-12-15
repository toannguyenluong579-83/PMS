# Hướng dẫn Sử dụng Hệ thống PMS - Project Management System

---

## 1. Cài đặt & Khởi chạy nhanh (Windows / Linux Server)

### Yêu cầu hệ thống
- **Node.js** phiên bản `>= 20.x` (đã kiểm thử ổn định trên Node.js `v26.13.1` / npm `11.20.0`).

### Các bước giải nén và chạy
1. Giải nén file `PMS_Production_Package_2026-11-21.zip` vào thư mục làm việc (ví dụ: `D:\PMS`).
2. Mở Terminal / PowerShell tại thư mục vừa giải nén và cài đặt thư viện:
   ```bash
   npm install
   ```
3. Tạo file cấu hình `.env` từ mẫu `.env.example`:
   ```bash
   copy .env.example .env
   ```
   Sau đó mở `.env` và điền các thông số thực tế:
   - `APP_URL`: Địa chỉ truy cập (vd `http://localhost:3000` khi chạy nội bộ, hoặc `https://pms.tenmien.vn` khi chạy Production).
   - `PMS_SESSION_SECRET`: Chuỗi bí mật ngẫu nhiên (tối thiểu 32 ký tự).
   - `GEMINI_API_KEY`: API Key Gemini (nếu sử dụng tính năng AI phân loại tài liệu và tìm kiếm ngữ cảnh).
   - `PMS_DATA_DIR`: Thư mục lưu dữ liệu tập trung (mặc định `./.pms-data`).
4. Build gói giao diện Production & PWA:
   ```bash
   npm run build
   ```
5. Khởi chạy hệ thống:
   - **Chạy Production:** `npm start`
   - **Chạy Development:** `npm run dev`
6. Mở trình duyệt truy cập `http://localhost:3000` (hoặc tên miền HTTPS đã cấu hình).

---

## 2. Đăng nhập lần đầu & Tài khoản mẫu

Hệ thống khởi tạo sẵn 11 tài khoản mẫu đại diện cho 5 vai trò (mật khẩu mặc định ban đầu: **`123456@`**):

| Vai trò | Mã vai trò | Email đăng nhập mẫu | Quyền hạn chính |
| :--- | :---: | :--- | :--- |
| **Giám đốc đầu tư** | `I` | `hoanganh@pms.vn` | Toàn quyền hệ thống: Tạo/xóa dự án, quản lý nhân sự, phân quyền, xem nhật ký truy cập & kiểm toán, duyệt cuối biểu mẫu. |
| **Ban QLDA / Giám đốc dự án** | `D` | `vana@pms.vn` | Quản lý toàn diện các dự án được giao, hợp đồng, pháp lý, tiến độ, duyệt cấp Ban QLDA, đóng rủi ro. |
| **Tư vấn giám sát (TVGS)** | `G` | `quangh@pms.vn` | Kiểm tra, xác nhận nhật ký hiện trường, duyệt kỹ thuật biểu mẫu PL02. |
| **Kỹ sư hiện trường** | `E` | `minh@pms.vn` | Lập nhật ký hiện trường, lập biểu mẫu nghiệm thu PL02, cập nhật tiến độ công việc được giao. |
| **Tài chính Kế toán** | `K` | `lank@pms.vn` | Kiểm soát số liệu tài chính, thanh toán hợp đồng, duyệt hồ sơ thanh toán BM `9.1`. |

> **Khuyến nghị bảo mật:** Sau khi đăng nhập lần đầu, vào menu **Tài khoản** (góc trên bên phải) để **đổi mật khẩu riêng** cho từng nhân sự.

---

## 3. Hướng dẫn các Phân hệ Nghiệp vụ Chính

1. **Dashboard Tổng hợp:**
   - Theo dõi KPI toàn danh mục dự án, biểu đồ phân bổ trạng thái, dự báo dòng tiền theo tháng và cảnh báo thông minh (vượt ngân sách, chậm tiến độ, hồ sơ quá hạn).
   - Xuất báo cáo PDF tổng hợp danh mục dự án và danh sách rủi ro.
2. **Quản lý Dự án & Đầu tư:**
   - Vai trò `I` bấm **+ Tạo dự án mới** để khởi tạo mã dự án (vd: `DA011`), chủ đầu tư, Tổng mức đầu tư (TMĐT), ngân sách dự toán và phân công nhân sự tham gia.
3. **Tiến độ (WBS & Công việc):**
   - Theo dõi cấu trúc WBS, ngày bắt đầu/kết thúc kế hoạch, % hoàn thành, công việc phụ thuộc và cảnh báo chậm hạn.
   - Hỗ trợ **Xuất / Nhập file Excel tiến độ** trực tiếp trong tab Tiến độ.
4. **Chi phí, Hợp đồng & Pháp lý:**
   - Quản lý danh mục hợp đồng nhà thầu, giá trị hợp đồng, phụ lục điều chỉnh, giá trị đã thanh toán.
   - Quản lý danh mục hồ sơ pháp lý theo nhóm, số hiệu, ngày ban hành, thời hạn và cảnh báo quá hạn.
5. **Biểu mẫu Nghiệm thu PL02 & Nhật ký Hiện trường:**
   - Kỹ sư (`E`) lập 24 loại biểu mẫu PL02 (đính kèm tệp Word, Excel, PDF, ảnh) -> trình duyệt tuần tự qua các cấp (`E -> G -> D -> K -> I`).
   - Khi biểu mẫu thanh toán **BM 9.1** được duyệt hoàn tất ở bước cuối, hệ thống **tự động cộng giá trị thanh toán (`tt`)** vào dự án.
6. **Nhân sự, Phân quyền & Kiểm toán (Audit Trail):**
   - Trong mục **Nhân sự & Phân quyền**:
     - Tab **Nhân sự & Phân công**: Thêm/sửa/xóa tài khoản, phân quyền chi tiết Xem/Sửa/Xóa theo từng dự án và từng thư mục tài liệu.
     - Tab **Nhật ký truy cập**: Theo dõi toàn bộ lượt đăng nhập thành công, thất bại và đăng xuất.
     - Tab **Kiểm toán & Lịch sử thay đổi**: Tra cứu ai đã thay đổi gì, vào lúc nào và gắn với mã dự án nào.

---

## 4. Cài đặt Ứng dụng PWA (Windows & iPhone)

- **Trên Windows (Chrome / Microsoft Edge):**
  - Truy cập trang web -> bấm biểu tượng **Cài đặt (Install PMS)** trên thanh địa chỉ hoặc trong mục **Cài đặt** để chạy PMS như ứng dụng độc lập trên Desktop.
- **Trên iPhone (Safari):**
  - Mở PMS bằng trình duyệt **Safari** -> bấm nút **Chia sẻ (Share)** ở thanh dưới -> chọn **Thêm vào MH chính (Add to Home Screen)** -> bấm **Thêm (Add)**.

---

## 5. Sao lưu & Phục hồi Dữ liệu Định kỳ

- **Sao lưu dữ liệu tập trung (`PMS_DATA_DIR`):**
  ```bash
  node scripts/backup_pms.mjs backup ./backups
  ```
- **Phục hồi từ bản sao lưu:**
  ```bash
  node scripts/backup_pms.mjs restore ./backups/pms-backup-<thoi-gian>
  ```
- Ngoài ra, Giám đốc đầu tư có thể kết nối **Google Drive Sync** trong mục **Đồng bộ Drive** để sao lưu mã hóa bổ sung lên Google Drive cá nhân/cơ quan.
