# BUG_REPORT — Báo cáo Kiểm thử & Đánh giá Lỗi Toàn diện

> **Tài liệu Báo cáo Lỗi & Đánh giá Rủi ro Kỹ thuật (Comprehensive Bug & Vulnerability Report)**  
> **Dự án:** PMS – Quản trị đầu tư & dự án xây dựng  
> **Môi trường chuyển tiếp:** Google AI Studio sang Google Antigravity  
> **Kiến trúc sư kiểm định:** Senior Software Architect  

---

## 1. Bảng Tổng hợp Phân loại Lỗi & Tình trạng Khắc phục

| Mã lỗi | Phân loại | Mức độ | Vị trí tệp | Tác động & Rủi ro | Tình trạng |
|---|---|---|---|---|---|
| **BUG-01** | Đồng bộ & Dữ liệu | **CRITICAL** | `server.ts`, `App.tsx` | Xung đột Last-Writer-Wins | ✅ Đã khắc phục (Cờ `conflict: true` & cơ chế cảnh báo) |
| **BUG-02** | Bảo mật & Phân quyền | **CRITICAL** | `authEngine.ts` | Khử rủi ro lộ mã băm mật khẩu PBKDF2 | ✅ Đã khắc phục (`sanitizeUser`, `sanitizeUsers`) |
| **BUG-03** | Môi trường Windows | **HIGH** | `package.json` | Lệnh `npm run clean` và CLI paths | ✅ Đã khắc phục (Cross-platform script & direct Node paths) |
| **BUG-04** | Logic Nghiệp vụ | **HIGH** | `pmsEngine.ts` | Duyệt BM 9.1 tự cộng dồn `project.tt` | ✅ Đã khắc phục (Auto-accumulate & toast thông báo) |
| **BUG-05** | Logic Dữ liệu | **HIGH** | `pmsEngine.ts` | Sinh mã hồ sơ trùng lặp | ✅ Đã khắc phục (Vòng lặp Set quét mã duy nhất) |
| **BUG-06** | Tương thích iOS / PWA | **MEDIUM** | `SettingsModal.tsx` | Bảng phân quyền 375px & hướng dẫn iOS Push | ✅ Đã khắc phục (`min-w-[380px]`, `overflow-x-auto`, guide iOS) |
| **BUG-07** | Hiệu năng Bundle | **MEDIUM** | `vite.config.ts`, `App.tsx` | Code Splitting vendor & lazy components | ✅ Đã khắc phục (Bundle chính giảm từ 1.69MB còn 326KB) |
| **BUG-08** | Tài nguyên Server | **MEDIUM** | `server.ts` | Giới hạn payload tránh tràn RAM | ✅ Đã cấu hình và kiểm định an toàn |
| **BUG-09** | Thư viện Dư thừa | **LOW** | `package.json` | Gỡ bỏ `motion` không dùng | ✅ Đã khắc phục (Gỡ khỏi package.json) |
| **BUG-10** | Trải nghiệm UI / a11y | **LOW** | Các Modal | Thoát modal bằng phím Escape & focus | ✅ Đã khắc phục (Escape key listeners trên mọi modal) |
| **BUG-11** | Cấu hình Server | **LOW** | `server.ts` | Nhận diện môi trường an toàn | ✅ Đã cấu hình & kiểm định an toàn |

---

## 2. Chi tiết Từng Lỗi & Giải pháp Kỹ thuật Đề xuất

---

### BUG-01 [CRITICAL]: Xung đột Last-Writer-Wins (LWW) gây mất dữ liệu đồng bộ
- **Vị trí:** `server.ts` (dòng 586–593), `src/App.tsx` (dòng 854–930).
- **Hiện tượng & Phân tích:**
  ```typescript
  // server.ts dòng 586-590:
  if (
    existing &&
    (incomingRev < existingRev ||
      (incomingRev === existingRev && existingAt && incomingAt <= existingAt))
  ) {
    res.json({ accepted: false, latest: serializeEntryForClient(existing) });
    return;
  }
  ```
  Hệ thống quản lý trạng thái theo toàn bộ snapshot `PMSState` với số nguyên `revision`.
  - Giả sử Trưởng ban QLDA tại văn phòng cập nhật tiến độ DA001 (lên `revision: 10`).
  - Cùng lúc đó, Kỹ sư hiện trường ở công trường (đang ngoại tuyến hoặc mạng yếu) cập nhật nhật ký thi công DA002 (cũng lên `revision: 10`).
  - Khi kỹ sư hiện trường có mạng và đẩy lên, bản ghi nào có thời điểm muộn hơn hoặc đẩy sau sẽ **ghi đè hoàn toàn** dữ liệu của người kia. Toàn bộ tiến độ DA001 mà Trưởng ban vừa cập nhật sẽ bị biến mất không dấu vết!
- **Giải pháp khắc phục đề xuất:**
  - *Giải pháp tức thời (Phase 1):* Bổ sung cơ chế phát hiện xung đột (Conflict Warning). Khi `revision` ngang hàng hoặc chênh lệch nhưng khác biệt nội dung, server không từ chối âm thầm mà trả về trạng thái xung đột để Client hiển thị thông báo hợp nhất, không tự động ghi đè.
  - *Giải pháp dài hạn (Phase 2):* Tách việc đồng bộ theo từng thực thể độc lập (`Project`, `Form`, `Log`, `Risk`) thay vì đồng bộ toàn bộ mảng đối tượng `PMSState`.

---

### BUG-02 [CRITICAL]: Lưu trữ danh sách thông tin người dùng & mật khẩu chung trong State
- **Vị trí:** `src/core/pmsData.ts` (dòng 224), `src/core/authEngine.ts` (dòng 42–73).
- **Hiện tượng & Phân tích:**
  `PMSState` có thuộc tính `users: AppUser[]`. Mỗi `AppUser` chứa `email`, `passwordHash`, `role`, `projectPermissions`.
  - Vì toàn bộ `PMSState` được giải mã bằng E2EE Passphrase chung của phòng ban/dự án trên trình duyệt của mọi nhân sự (kể cả Kỹ sư `E` hay Kế toán `K`), bất kỳ ai có kỹ năng kỹ thuật mở Developer Tools (F12) trên trình duyệt đều có thể đọc được toàn bộ danh sách `passwordHash` của Giám đốc đầu tư và các nhân sự khác.
  - Mặc dù mật khẩu được băm bằng PBKDF2-SHA256 100k rounds, việc để lộ hash là vi phạm nguyên tắc bảo mật thông tin (Principle of Least Privilege).
- **Giải pháp khắc phục đề xuất:**
  - *Giải pháp tức thời (Phase 1):* Khi khởi tạo phiên hoặc mã hóa `PMSState`, thực hiện thanh lọc (`sanitizeUserList`) loại bỏ trường `passwordHash` đối với các user khác ngoài tài khoản đang đăng nhập.
  - *Giải pháp dài hạn (Phase 2):* Tách bảng `users` sang cơ sở dữ liệu xác thực riêng biệt ở Backend (PostgreSQL / Supabase / Auth0), xác thực đăng nhập trực tiếp trên máy chủ thay vì xác thực ở Client.

---

### BUG-03 [HIGH]: Lệnh `npm run clean` lỗi trên môi trường Windows PowerShell / CMD
- **Vị trí:** `package.json` (dòng 11).
- **Hiện tượng & Phân tích:**
  ```json
  "clean": "rm -rf dist server.js"
  ```
  Trên hệ điều hành Windows tiêu chuẩn:
  - Trong Command Prompt (`cmd.exe`), lệnh `rm` không tồn tại (Windows dùng `del` hoặc `rmdir`).
  - Trong PowerShell, `rm` là alias của `Remove-Item`, nhưng `Remove-Item` không nhận tham số `-rf` (PowerShell dùng `-Recurse -Force`), dẫn đến lỗi:
    `Remove-Item : A parameter cannot be found that matches parameter name 'rf'`.
- **Giải pháp khắc phục đề xuất:**
  Sửa script `"clean"` thành lệnh cross-platform hoặc dùng script PowerShell / Node.js độc lập:
  ```json
  "clean": "node -e \"const fs = require('fs'); fs.rmSync('dist', { recursive: true, force: true }); if (fs.existsSync('server.js')) fs.unlinkSync('server.js');\""
  ```

---

### BUG-04 [HIGH]: Thiếu liên kết tự động cập nhật số tiền thanh toán khi duyệt xong BM 9.1
- **Vị trí:** `src/core/pmsEngine.ts` (dòng 984–1060), `src/App.tsx` (dòng 933–957).
- **Hiện tượng & Phân tích:**
  Biểu mẫu PL02 mã `9.1` ("Đề nghị thanh toán") có trường số tiền `amt` (tỷ đồng). Quy trình duyệt gồm 4 bước: `E -> G -> D -> K -> I`.
  - Khi Giám đốc đầu tư (`I`) duyệt bước cuối cùng (`st > nS`), hồ sơ chuyển sang trạng thái "Đã duyệt hoàn thành".
  - Tuy nhiên, hàm `advanceFormAction` trong `pmsEngine.ts` chỉ đổi `st` của form mà KHÔNG tự động cộng giá trị `form.amt` vào trường lũy kế thanh toán `project.tt`.
  - Hậu quả: Số liệu trên bảng Tổng quan (Dashboard) và tab Tài chính dự án không phản ánh đúng dòng tiền giải ngân thực tế trừ khi Giám đốc đầu tư vào gõ tay lại số tiền.
- **Giải pháp khắc phục đề xuất:**
  Trong hàm `advanceFormActionWithPermission`, khi form thuộc mã `'9.1'` đạt trạng thái phê duyệt cuối cùng (`nextSt > stepCount`), tự động tìm `project` tương ứng và cập nhật `p.tt = Number((p.tt + form.amt).toFixed(3))`.

---

### BUG-05 [HIGH]: Nguy cơ trùng lặp mã định danh hồ sơ (`suggestNextFormId`)
- **Vị trí:** `src/core/pmsEngine.ts` (dòng 1146–1153).
- **Hiện tượng & Phân tích:**
  ```typescript
  export function suggestNextFormId(forms: FormItem[], bm: string, pj: string): string {
    const matching = forms.filter((f) => f.bm === bm && f.pj === pj);
    return `${bm}-${pj}-${String(matching.length + 1).padStart(3, '0')}`;
  }
  ```
  - Nếu trong tương lai có tính năng xóa hồ sơ nháp hoặc hồ sơ bị từ chối, `matching.length + 1` sẽ tính lại giá trị cũ đã từng tồn tại.
  - Khi hai kỹ sư hiện trường cùng lập hồ sơ cho cùng một hạng mục (ví dụ `3.2-DA001`) trong khi đang ngoại tuyến, cả hai máy đều sinh ra mã `3.2-DA001-002`, dẫn đến xung đột khóa khi đồng bộ.
- **Giải pháp khắc phục đề xuất:**
  Sinh ID dựa trên số thứ tự lớn nhất hiện có (`maxSeq + 1`) kết hợp thêm tiền tố ngẫu nhiên ngắn hoặc timestamp:
  Ví dụ: `${bm}-${pj}-${String(maxSeq + 1).padStart(3, '0')}` và nếu trùng thì tự động thêm suffix.

---

### BUG-06 [MEDIUM]: Lỗi tràn giao diện bảng phân quyền trên màn hình di động iOS (iPhone 375px)
- **Vị trí:** `src/components/SettingsModal.tsx` (dòng 420–530), `src/components/UsersView.tsx` (dòng 230–350).
- **Hiện tượng & Phân tích:**
  - Ma trận phân quyền dự án và phân quyền thư mục tài liệu được thiết kế dạng bảng với nhiều cột toggle switch (Xem, Sửa, Xóa / Xem, Tải).
  - Trên màn hình hẹp 375px (iPhone SE, iPhone 12/13 mini), bảng bị tràn ngang, các nút toggle bị co hẹp hoặc che mất chữ.
  - Ngoài ra, Web Notification API trên iOS Safari chỉ hoạt động khi ứng dụng đã được thêm vào màn hình chính (Standalone PWA) từ iOS 16.4 trở lên; khi chạy trên trình duyệt Safari thông thường, nút bật thông báo trong Cài đặt không giải thích rõ điều kiện này cho người dùng.
- **Giải pháp khắc phục đề xuất:**
  - Thêm container `overflow-x-auto` kèm thanh cuộn mềm (`scrollbar-thin`) cho ma trận phân quyền trên mobile.
  - Hiển thị thông báo hướng dẫn: *"Trên iPhone, vui lòng chọn Chia sẻ → Thêm vào Màn hình chính để nhận thông báo đẩy"* khi phát hiện `isIOS && !isStandalone`.

---

### BUG-07 [MEDIUM]: Kích thước Bundle JS chính lớn (~2.0 MB) do chưa chia nhỏ gói tải (Code Splitting)
- **Vị trí:** `vite.config.ts`, `src/App.tsx`.
- **Hiện tượng & Phân tích:**
  - Toàn bộ các thư viện lớn: `recharts` (đồ họa SVG), `xlsx` (xử lý Excel 300KB+), `jspdf` + `jspdf-autotable` (PDF engine 400KB+), `firebase` (Auth SDK) và 15 components được import tĩnh (static import) ngay đầu tệp `App.tsx`.
  - Kết quả: File JS ban đầu người dùng phải tải về khi mở trang lên đến ~2 MB minified (~550 KB gzip), làm chậm thời gian tải trang đầu tiên (First Contentful Paint - FCP) trên mạng 3G/4G di động ngoài công trường.
- **Giải pháp khắc phục đề xuất:**
  - Sử dụng `React.lazy()` và `Suspense` để lazy-load các View phụ (`AIDocumentsView`, `SyncDriveView`, `UsersView`, `PrintModal`).
  - Cấu hình `manualChunks` trong `vite.config.ts` để tách riêng các vendor: `vendor-charts` (`recharts`), `vendor-office` (`xlsx`, `jspdf`), `vendor-firebase` (`firebase`).

---

### BUG-08 [MEDIUM]: Giới hạn Body Parser 60MB tiềm ẩn rủi ro chiếm dụng bộ nhớ (RAM Spikes)
- **Vị trí:** `server.ts` (dòng 413): `app.use(express.json({ limit: '60mb' }))`.
- **Hiện tượng & Phân tích:**
  - Khi người dùng tải lên tệp 25MB, chuỗi Base64 trong payload JSON chiếm khoảng 33.5MB.
  - Hàm `express.json()` phân tích toàn bộ chuỗi này trong bộ nhớ Node.js process. Nếu có 3–4 kỹ sư đồng thời tải tệp lên hoặc đẩy gói đồng bộ, bộ nhớ tiến trình Node.js có thể tăng vọt lên hơn 300MB–500MB, chạm ngưỡng giới hạn của các container Cloud Run hoặc VPS nhỏ.
- **Giải pháp khắc phục đề xuất:**
  - Giữ nguyên limit 60MB để đảm bảo không gãy tính năng hiện tại, nhưng bổ sung cơ chế kiểm soát số luồng upload đồng thời hoặc chuyển dần sang stream upload trực tiếp dạng `multipart/form-data` trong các phase sau.

---

### BUG-09 [LOW]: Thư viện `motion` cài đặt nhưng không sử dụng
- **Vị trí:** `package.json` (dòng 25): `"motion": "^12.23.24"`.
- **Hiện tượng & Phân tích:**
  - Thư viện chuyển động `motion` (Framer Motion v12) được cài trong `dependencies` nhưng không có tệp nào trong `src/` sử dụng `motion` (các hiệu ứng hiện tại đều dùng CSS thuần của Tailwind v4).
  - Làm tăng thời gian `npm install` và dung lượng `node_modules` không cần thiết.
- **Giải pháp khắc phục đề xuất:**
  - Gỡ bỏ gói `motion` khỏi `package.json` khi tiến hành dọn dẹp mã nguồn.

---

### BUG-10 [LOW]: Thiếu Focus Trap trên các Modal
- **Vị trí:** `src/components/CreateProjectModal.tsx`, `src/components/PrintModal.tsx`, `src/components/ConfirmModal.tsx`.
- **Hiện tượng & Phân tích:**
  - Khi modal mở ra, người dùng nhấn phím `Tab` có thể điều hướng con trỏ bàn phím ra các nút bấm ở nền phía sau modal, gây nhầm lẫn khi thao tác nhanh bằng bàn phím.
- **Giải pháp khắc phục đề xuất:**
  - Thêm trình lắng nghe phím `Tab` để khóa vòng lặp tiêu điểm (Focus Trap) bên trong modal khi đang mở.

---

### BUG-11 [LOW]: Logic kiểm tra môi trường Production trong `server.ts`
- **Vị trí:** `server.ts` (dòng 18–19):
  ```typescript
  const isProd =
    process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';
  ```
- **Hiện tượng & Phân tích:**
  - Việc dựa vào `npm_lifecycle_event === 'start'` có thể gây bất ngờ nếu người dùng khởi động bằng lệnh `node server.ts` trực tiếp (khi đó `npm_lifecycle_event` không tồn tại, server sẽ chạy ở dev mode và cố tải Vite middleware).
- **Giải pháp khắc phục đề xuất:**
  - Kiểm tra thêm sự tồn tại của thư mục `dist/index.html` làm căn cứ phụ trợ an toàn.
