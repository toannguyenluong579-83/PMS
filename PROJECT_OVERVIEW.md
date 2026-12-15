# PROJECT_OVERVIEW — Hệ thống Quản trị Đầu tư & Dự án (PMS)

> **Tài liệu Khảo sát Kiến trúc Toàn diện & Báo cáo Hiện trạng Phần mềm (PMS Architectural Assessment & Baseline Report)**  
> **Dự án:** PMS – Quản trị đầu tư & dự án xây dựng  
> **Môi trường chuyển tiếp:** Google AI Studio sang **Google Antigravity**  
> **Nguyên tắc xuyên suốt:** **KHÔNG viết lại phần mềm, KHÔNG xóa chức năng, KHÔNG tự ý thay đổi giao diện và nghiệp vụ.**

---

## 1. Giới thiệu tổng quan hệ thống

**PMS (Project Management System – Quản trị đầu tư & dự án)** là nền tảng quản trị vòng đời dự án đầu tư xây dựng tích hợp, được thiết kế chuyên biệt cho các chủ đầu tư, ban quản lý dự án, đơn vị tư vấn giám sát và nhà thầu xây dựng tại Việt Nam.

Phần mềm kết hợp mô hình **Offline-First SPA (Single Page Application)** chạy trên nền Web / PWA với **Node.js Express Backend Relay**, hỗ trợ đồng bộ dữ liệu thời gian thực mã hóa đầu cuối (**E2EE AES-256-GCM**), tích hợp trợ lý trí tuệ nhân tạo **Google Gemini AI** và sao lưu tự động lên **Google Drive**.

### Các nhóm người dùng & vai trò nghiệp vụ (RBAC):
Hệ thống quản lý truy cập và quy trình xét duyệt hồ sơ theo 5 vai trò chuyên trách:
1. **Giám đốc đầu tư (`I` - Investment Director):** Lãnh đạo cấp cao, phê duyệt chủ trương, ngân sách TMĐT, phân bổ hạn mức chi phí, tạo/xóa dự án, quản trị danh sách nhân sự và phân quyền ma trận truy cập dự án/thư mục tài liệu, xuất gói mã nguồn hệ thống.
2. **Giám đốc dự án (`D` - Project Director):** Quản lý điều hành dự án được phân công, giám sát tiến độ WBS/Gantt, theo dõi hợp đồng, dòng tiền giải ngân, rủi ro, và phê duyệt hồ sơ nghiệm thu/thanh toán giai đoạn 2.
3. **Tư vấn Giám sát (`G` - Supervisor Engineer):** Giám sát thi công tại hiện trường, kiểm tra nghiệm thu vật liệu (PL02 Nhóm 2), nghiệm thu công việc xây dựng (PL02 Nhóm 3), xác nhận nhật ký công trường hàng ngày.
4. **Kỹ sư hiện trường (`E` - Field Engineer / Contractor):** Lập biên bản, soạn thảo phiếu yêu cầu nghiệm thu (PL02 Nhóm 1, 2, 3), ghi chép nhật ký công trường kèm ảnh chụp/tệp đính kèm, cập nhật % khối lượng thi công thực tế.
5. **Kế toán dự án (`K` - Project Accountant):** Kiểm tra đối chiếu hồ sơ thanh toán khối lượng hoàn thành (PL02 Mẫu 9.1), theo dõi tạm ứng, giải ngân và lũy kế thanh toán theo hợp đồng.

---

## 2. Cấu trúc thư mục dự án & Phân tích chi tiết từng tệp tin

```text
d:\Quan ly du an\pms-–-quản-trị-đầu-tư-&-dự-án\
├── .aistudio/                     # Thư mục lưu vết build từ môi trường Google AI Studio cũ
├── .env.example                   # Tệp mẫu khai báo biến môi trường (Gemini API, App URL, Relay config)
├── .gitignore                     # Danh sách loại trừ Git (node_modules, dist, .env, .pms-data)
├── .vscode/                       # Cấu hình IDE Visual Studio Code
│   ├── extensions.json            # Gợi ý extension hỗ trợ (Tailwind, TypeScript, ESLint)
│   ├── launch.json                # Cấu hình debug F5 chạy server.ts
│   └── tasks.json                 # Cấu hình tasks build, lint, dev
├── bun.lock                       # Lockfile bun (tham khảo phụ)
├── firebase-applet-config.json    # Cấu hình Firebase Web & Google OAuth Client ID
├── index.html                     # File HTML chính, cấu hình PWA meta, Apple mobile web app, Fonts
├── metadata.json                  # Metadata applet định danh năng lực Server-side Gemini API
├── package.json                   # Khai báo dependency, devDependency và npm scripts
├── README.md                      # Tài liệu hướng dẫn mở & chạy dự án bằng VS Code / Node.js
├── server.ts                      # Backend Express: E2EE Relay, Blob Store, Gemini AI proxy, Vite middleware
├── tsconfig.json                  # Cấu hình trình biên dịch TypeScript (ES2022, React JSX, noEmit)
├── vite.config.ts                 # Cấu hình Vite 8, React plugin, Tailwind v4, VitePWA Workbox
├── public/                        # Thư mục tài nguyên tĩnh phục vụ PWA & Export
│   ├── apple-touch-icon.png       # Biểu tượng ứng dụng trên iOS Home Screen
│   ├── icon.svg                   # Biểu tượng vector hệ thống PMS
│   ├── pwa-192x192.png            # Icon PWA chuẩn kích thước 192px
│   ├── pwa-512x512.png            # Icon PWA chuẩn kích thước 512px
│   ├── pwa-maskable-512x512.png   # Icon PWA maskable thích ứng viền thiết bị Android
│   ├── fonts/                     # Font chữ phục vụ xuất báo cáo PDF tiếng Việt có dấu
│   │   ├── DejaVuSans.ttf         # Font chuẩn không chân DejaVuSans
│   │   └── DejaVuSans-Bold.ttf    # Font in đậm DejaVuSans-Bold
│   └── assets/aistudio/           # Tài liệu đính kèm và hình ảnh mẫu thử nghiệm
└── src/                           # Toàn bộ mã nguồn TypeScript / React
    ├── main.tsx                   # Điểm khởi động ứng dụng React, đăng ký Service Worker
    ├── App.tsx                    # Controller trung tâm (2.613 dòng), quản lý State, Router, Sync, Auth Gate
    ├── index.css                  # Cấu hình CSS toàn cục, Tailwind v4, biến theme, pb-safe, in ấn
    ├── core/                      # Lõi nghiệp vụ độc lập UI (Pure TypeScript & Unit tests)
    │   ├── pmsData.ts             # Định nghĩa Type/Interface, Danh mục PL02 (24 mẫu), Seed Projects, Seed Users
    │   ├── pmsEngine.ts           # Logic RBAC, tiến độ, dòng tiền, máy trạng thái hồ sơ PL02, cảnh báo thông minh
    │   ├── authEngine.ts          # Xác thực mật khẩu PBKDF2-SHA256 100k vòng, chuẩn hóa email
    │   ├── cryptoVault.ts         # Mã hóa AES-256-GCM, PBKDF2, băm SHA256 (WebCrypto & Pure-JS fallback)
    │   ├── aiChatHelpers.ts       # Định nghĩa System Instructions 3 vai trò, lọc ngữ cảnh, bộ bóc tách SSE
    │   ├── remotePairing.ts       # Cơ chế mã hóa URL tham số ?pair= sinh mã QR ghép nối PC - Mobile
    │   ├── excelScheduleBuilder.ts# Đọc và ghi workbook Excel (.xlsx) lịch tiến độ hạng mục thi công
    │   ├── pdfReportBuilder.ts    # Chuẩn bị cấu trúc bảng số liệu báo cáo Dự án và Rủi ro phục vụ xuất PDF
    │   ├── zipBuilder.ts          # Đóng gói toàn bộ source code thành tệp .zip không phụ thuộc nhị phân ngoài
    │   └── *.test.ts              # 8 bộ kiểm thử đơn vị với hơn 50 test cases chuẩn
    ├── hooks/                     # Custom React Hooks
    │   ├── useOnlineStatus.ts     # Giám sát trạng thái kết nối mạng kết hợp mô phỏng ngắt mạng
    │   └── usePWAInstall.ts       # Xử lý sự kiện cài đặt PWA và nhận diện iOS Standalone
    ├── services/                  # Các dịch vụ tương tác ngoại vi & lưu trữ
    │   ├── offlineVaultDb.ts      # Quản lý IndexedDB v2 (vault, outbox, meta, blobs, blob_outbox)
    │   ├── blobVault.ts           # Tách tệp nhị phân > 32KB thành Blob mã hóa độc lập và tải lên server
    │   ├── pmsSession.ts          # Quản lý phiên đăng nhập máy chủ X-PMS-Auth và kênh X-PMS-Channel-Auth
    │   ├── aiClient.ts            # Client gọi API Gemini (/api/ai/*) phân loại tệp, tìm kiếm ngữ cảnh, chat SSE
    │   ├── fileAttachments.ts     # Xử lý đọc file đính kèm (giới hạn 10MB), tích hợp Blob offload
    │   ├── googleDriveAuth.ts     # Đăng nhập Google Drive qua Firebase Auth Popup lấy OAuth2 Access Token
    │   ├── googleDriveSync.ts     # Đồng bộ ngầm appDataFolder và sao lưu thư mục PMS E2EE Backups
    │   ├── pdfExport.ts           # Trình xuất file PDF (jsPDF + autotable + nhúng font tiếng Việt)
    │   ├── excelSchedule.ts       # Trigger tải và phân tích bảng tính Excel tiến độ dự án
    │   └── pushNotifications.ts   # Quản lý Web Notification API cục bộ với chế độ Quiet Hours (22h - 6h)
    └── components/                # 15 thành phần giao diện người dùng chuyên biệt
        ├── LoginView.tsx          # Giao diện đăng nhập Email/Mật khẩu an toàn
        ├── DashboardView.tsx      # Màn hình Tổng quan: KPI, biểu đồ trạng thái, dòng tiền, cảnh báo
        ├── DashboardChatWidget.tsx# Hộp thoại chat AI Gemini trực tiếp trên Dashboard với SSE streaming
        ├── ProjectView.tsx        # Màn hình Chi tiết dự án: Tiến độ Gantt, Tài chính, Biểu mẫu, Nhân sự
        ├── FormsView.tsx          # Quản lý luồng duyệt 24 biểu mẫu PL02 đa cấp, đính kèm file, ghi chú duyệt
        ├── LogsRisksView.tsx      # Quản lý Nhật ký thi công hiện trường và Sổ theo dõi Rủi ro / Phát sinh
        ├── AIDocumentsView.tsx    # Trung tâm Tài liệu AI: 5 thư mục chuyên biệt, phân loại AI, phân quyền tải
        ├── SyncDriveView.tsx      # Trung tâm Đồng bộ: E2EE Relay, QR Pairing, Google Drive, Tải mã nguồn ZIP
        ├── UsersView.tsx          # Quản lý người dùng, tạo tài khoản, đổi vai trò, đặt lại mật khẩu
        ├── AccountModal.tsx       # Modal thông tin cá nhân & bắt buộc đổi mật khẩu mới
        ├── SettingsModal.tsx      # Cài đặt giao diện, thông báo, ma trận phân quyền dự án & thư mục
        ├── CreateProjectModal.tsx # Modal khởi tạo dự án đầu tư mới dành cho Giám đốc đầu tư
        ├── ContextualSearchModal.tsx # Hộp thoại tìm kiếm ngữ cảnh Ctrl+K kết hợp AI và heuristic
        ├── PrintModal.tsx         # Xem trước và in biên bản biểu mẫu PL02
        └── ConfirmModal.tsx       # Hộp thoại xác nhận thao tác nguy hiểm (xóa dự án, reset seed)
```

---

## 3. Phân loại trạng thái các chức năng (Thực tế vs Demo/Mock)

### A. Nhóm chức năng HOÀN THIỆN & HOẠT ĐỘNG THỰC TẾ
Các chức năng này đã có logic xử lý đầy đủ ở Frontend và Backend, hoạt động ổn định:

| Phân hệ chức năng | Trạng thái kỹ thuật | Mô tả chi tiết triển khai |
|---|---|---|
| **Đăng nhập & Phiên làm việc** | Hoạt động 100% | Xác thực email nhân sự, kiểm tra hash mật khẩu PBKDF2-SHA256 100.000 vòng (`authEngine.ts`), cấp token phiên HMAC-SHA256 `X-PMS-Auth` (hạn 24h), bắt buộc đổi mật khẩu ở lần đầu đăng nhập. |
| **Tổng quan Đầu tư (Dashboard)** | Hoạt động 100% | Tính toán 6 thẻ chỉ số tài chính/tiến độ, bộ lọc đa chiều (quý, ngân sách, chủ đầu tư, tìm kiếm), biểu đồ tròn trạng thái, biểu đồ dòng tiền Recharts, cảnh báo trễ hạn, xuất PDF tổng quan tiếng Việt chuẩn font. |
| **Quản lý Tiến độ (WBS/Gantt)** | Hoạt động 100% | Theo dõi 6 giai đoạn chuẩn, tính chỉ số sức khỏe dự án (`calcProjectHealth`), sửa % tiến độ, thêm/sửa/xóa task chi tiết, **Xuất & Nhập lịch tiến độ bằng file Excel `.xlsx`** hai chiều. |
| **Quy trình Hồ sơ PL02** | Hoạt động 100% | Quản lý 24 loại biên bản nghiệm thu theo Nghị định xây dựng, luồng duyệt nhiều bước (`E -> G -> D -> K -> I`), bắt buộc nhập lý do khi yêu cầu sửa hoặc từ chối, đính kèm file `<= 10MB/tệp`, xem trước & in biên bản. |
| **Nhật ký & Rủi ro công trường** | Hoạt động 100% | Ghi nhật ký thời tiết, quân số nhân lực, công việc thực hiện, vướng mắc kèm tệp ảnh; Sổ theo dõi rủi ro và chi phí phát sinh có kiểm soát số âm và cập nhật trạng thái xử lý theo vai trò. |
| **Kho tài liệu & 5 Thư mục** | Hoạt động 100% | Quản lý tệp trong 5 thư mục: Hợp Đồng, Thanh toán, Hồ sơ pháp lý, Báo cáo tuần, Báo cáo tháng; phân quyền Xem/Tải riêng theo từng nhân sự; upload tệp `<= 25MB`, phân loại thông minh bằng Gemini AI hoặc Heuristic. |
| **Mã hóa E2EE & Đồng bộ PC-Mobile** | Hoạt động 100% | Mã hóa AES-256-GCM toàn bộ dữ liệu tại client, tạo mã QR ghép nối nhanh (`?pair=...`), truyền tin thời gian thực qua Server SSE (`/api/sync/stream`) và lưu trữ Blob ngoại tuyến trên Server (`500MB/kênh`). |
| **Sao lưu Google Drive** | Hoạt động 100% | Kết nối Google OAuth qua Firebase Auth popup, đồng bộ ngầm tệp JSON vào `appDataFolder` và sao lưu bản snapshot người dùng nhìn thấy trong thư mục `PMS E2EE Backups`. |
| **Trợ lý AI & Tìm kiếm ngữ cảnh** | Hoạt động 100% | Chat AI streaming đa vòng (Dashboard) với 3 vai trò chuyên môn; Tìm kiếm ngữ cảnh toàn hệ thống (`Ctrl+K`) tự mở rộng từ khóa tiếng Việt và chấm điểm phù hợp. |

### B. Nhóm chức năng MỚI LÀ GIAO DIỆN DEMO / CHƯA ĐẦY ĐỦ VỀ MẶT NGHIỆP VỤ SÂU
Các chức năng này đã có giao diện hiển thị nhưng phần lõi dữ liệu backend hoặc logic liên kết sâu còn đơn giản hóa:

1. **Quản lý Hợp đồng chuyên sâu (Contract Entity):** Hiện chỉ là trường số tổng `p.hd` (tỷ đồng) trên dự án và thư mục upload file `hop_dong`. Chưa có thực thể Hợp đồng độc lập với các trường: Số hợp đồng, nhà thầu ký kết, ngày hiệu lực, ngày bảo hành, tiến độ thanh toán từng đợt cam kết, bảo lãnh thực hiện hợp đồng.
2. **Quản lý Thanh toán & Dòng tiền tự động:** Hiện có trường số tổng `p.tt` và biểu mẫu PL02 mã `9.1` ("Đề nghị thanh toán"). Tuy nhiên, khi phê duyệt hoàn tất biểu mẫu 9.1, số tiền chưa tự động lũy kế cộng vào `p.tt` của dự án mà người dùng vẫn phải sửa thủ công ở tab Tài chính. Biểu đồ dòng tiền trên Dashboard là phân bổ ước tính theo trọng số 6 giai đoạn cố định chứ chưa lấy từ dòng tiền kế toán thực.
3. **Quản lý Pháp lý dự án:** Hiện chỉ là thư mục tệp `phap_ly` và phase 1 tiến độ. Chưa có bảng kiểm soát (checklist) vòng đời pháp lý bắt buộc (Chủ trương ĐT, BCNCKT, PCCC, ĐTM, GPXD, Nghiệm thu PCCC, Chấp thuận đưa vào sử dụng) kèm thời hạn hiệu lực và cơ quan cấp phép.
4. **Báo cáo tuần/tháng tự động:** Hiện chỉ là 2 thư mục tải tệp tĩnh và 2 mẫu xuất PDF danh sách dự án / rủi ro. Chưa có công cụ tổng hợp tự động số liệu từ nhật ký + tiến độ + hồ sơ thành biên bản báo cáo tuần/tháng dạng văn bản hoàn chỉnh.
5. **Trường `driveFileId` trong tài liệu:** Đã khai báo trong type `AIDocument` nhưng hiện tại toàn bộ file upload lớn đều chuyển vào Server Blob Store cục bộ (`.pms-data/blobs`), chưa có luồng đẩy tệp nhị phân trực tiếp lên Google Drive để lưu `driveFileId`.
6. **Web Push Notification khi đóng ứng dụng:** Hiện Web Notification API chỉ kích hoạt khi tab trình duyệt đang mở; chưa tích hợp VAPID Web Push Service Worker ngầm khi đóng hoàn toàn trình duyệt.

### C. Dữ liệu giả lập / Dữ liệu mẫu (Seed Data)
- **10 dự án mẫu (`DA001` - `DA010`):** Khởi tạo từ `SEED_PROJECTS` khi kho dữ liệu rỗng (`seedVersion = 5`).
- **11 người dùng mẫu (`SEED_USERS`):** Gồm các vai trò I, D, G, E, K với email `@pms.vn` và mật khẩu khởi tạo mặc định `123456@`.
- **Hồ sơ mẫu & Tài liệu mẫu:** Gồm 10 hồ sơ PL02, 2 nhật ký, 3 rủi ro, và 7 tài liệu (trong đó `DOC-001` và `DOC-003` là tệp mô tả giả lập không có file nhị phân đính kèm thực tế).
- **Nút "Kiểm thử chế độ ngoại tuyến":** Trong modal Cài đặt và Đồng bộ là cờ test dành cho nhà phát triển để mô phỏng mất kết nối mạng.

---

## 4. Hiện trạng Công nghệ & Thư viện

- **Frontend Framework:** React 19 (`react` 19.0.1, `react-dom` 19.0.1).
- **Styling Engine:** Tailwind CSS v4 (`tailwindcss` 4.3.3, `@tailwindcss/vite` 4.3.3).
- **Build Tool:** Vite 8 (`vite` 8.3.0, `@vitejs/plugin-react` 6.1.1).
- **PWA / Service Worker:** `vite-plugin-pwa` 2.0.0 (Workbox 7).
- **Biểu đồ & Hiển thị:** `recharts` 3.10.1, `lucide-react` 0.546.0.
- **Xử lý Tệp & Xuất bản:** `jspdf` 4.2.1, `jspdf-autotable` 5.0.9, `xlsx` (SheetJS) 0.18.5, `qrcode` 1.5.4.
- **Cloud OAuth:** `firebase` 13.3.0 (`firebase/app`, `firebase/auth`).
- **Backend Server:** Node.js v22/v26, Express 4.21.2, TypeScript `tsx` 4.21.0.
- **AI SDK:** `@google/genai` 3.3.0 (Official Google Gen AI SDK).
- **Mã hóa:** WebCrypto API + Pure TypeScript Fallback (AES-256-GCM, PBKDF2-SHA256 100.000 iterations, SHA-256).
- **Thư viện dư thừa:** `motion` 12.23.24 (có trong `package.json` nhưng không có bất kỳ lệnh import nào trong mã nguồn).

---

## 5. Kết luận & Khuyến nghị kiến trúc chuyển tiếp

Hệ thống PMS hiện tại có cấu trúc mã nguồn rất gọn gàng, tính năng nghiệp vụ sâu sát thực tế quản lý dự án xây dựng tại Việt Nam, đặc biệt là quy chuẩn 24 biểu mẫu nghiệm thu PL02 và cơ chế bảo vệ dữ liệu ngoại tuyến E2EE.

Trước khi tiến hành nâng cấp mã nguồn, cần tuân thủ triệt để:
1. **Bảo toàn 100% giao diện và nghiệp vụ hiện hữu.**
2. **Khắc phục các lỗi vận hành cross-platform trên Windows & iOS.**
3. **Chuẩn hóa hạ tầng Backend & CSDL từng bước để hệ thống sẵn sàng vận hành ổn định trong môi trường Google Antigravity.**
