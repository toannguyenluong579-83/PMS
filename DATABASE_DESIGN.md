# DATABASE_DESIGN — Thiết kế Cơ sở Dữ liệu PMS

> **Tài liệu Thiết kế Dữ liệu Hiện tại & Quy hoạch CSDL Quan hệ Mục tiêu (Database Design Document - DDD)**  
> **Dự án:** PMS – Quản trị đầu tư & dự án xây dựng  
> **Kiến trúc sư:** Senior Software Architect  

---

## 1. Phân tích Mô hình Lưu trữ Dữ liệu Hiện tại (Current Data Architecture)

Hệ thống PMS hiện tại vận hành theo mô hình **Offline-First Vault Storage**:
1. **Phía Client:** Sử dụng **IndexedDB v2** (`pms_e2ee_vault_db`) với 5 Object Stores:
   - `vault`: Lưu bản ghi duy nhất `active_envelope` chứa toàn bộ cây trạng thái `PMSState` đã được mã hóa AES-256-GCM.
   - `blobs`: Lưu các gói tệp nhị phân mã hóa lớn hơn 32 KB (`StoredEncryptedBlobRecord`).
   - `outbox`: Hàng đợi lưu các thao tác thay đổi dữ liệu khi đang ngoại tuyến (`OutboxMutation`).
   - `blob_outbox`: Hàng đợi lưu các tệp nhị phân cần tải lên khi có mạng trở lại (`BlobOutboxEntry`).
   - `meta`: Lưu thông tin thiết bị (`device_id`), cấu hình đồng bộ (`sync_settings`), và phiên đăng nhập (`auth_session`).
2. **Phía Server:** Lưu trữ bền vững dạng tệp trên đĩa cứng tại thư mục `PMS_DATA_DIR` (mặc định `.pms-data/`):
   - `relay-channels.json`: Lưu trữ `EncryptedRelayEntry` mới nhất theo từng `channelId`.
   - `blobs/<channelId>/<blobId>.json`: Lưu từng tệp mã hóa kèm siêu dữ liệu và thời điểm cập nhật.
   - `.session-secret`: Lưu khóa ký HMAC-SHA256 của máy chủ.

---

## 2. Cấu trúc Thực thể Dữ liệu Hiện hành (Current State Schema)

```mermaid
erDiagram
    PMSState ||--|{ Project : contains
    PMSState ||--|{ AppUser : contains
    PMSState ||--|{ FormItem : contains
    PMSState ||--|{ SiteLog : contains
    PMSState ||--|{ RiskItem : contains
    PMSState ||--|{ AIDocument : contains
    PMSState ||--|| LayoutPreferences : contains

    Project ||--|{ ProjectTask : has
    FormItem ||--o{ FormAttachment : attaches
    FormItem ||--o{ ApprovalNoteEntry : logs
    FormItem ||--o{ SignatureEntry : signs
    SiteLog ||--o{ FormAttachment : attaches
    AppUser ||--o{ ProjectPermissionSet : configures
    AppUser ||--o{ DocumentFolderPermissionSet : configures
```

### Chi tiết các Interface TypeScript chính:
- **`PMSState`:** Cấu trúc gốc chứa: `seedVersion`, `me` (ID người dùng hiện hành), `revision` (số nguyên tăng dần), `updatedAt` (ISO timestamp), `projects[]`, `users[]`, `forms[]`, `logs[]`, `risks[]`, `documents[]`, `dismissedAlertIds[]`, `layout`.
- **`Project`:** `code` (khóa chính ví dụ: DA001), `name`, `investor`, `start`, `tmdt` (Tổng mức đầu tư), `bud` (Dự toán), `hd` (Hợp đồng), `nt` (Nghiệm thu), `tt` (Thanh toán), `fc` (Dự báo chi phí hoàn thành), `tasks[]`.
- **`ProjectTask`:** `n` (Tên hạng mục), `ps` (Ngày bắt đầu KH), `pe` (Ngày kết thúc KH), `p` (Tiến độ % 0..100), `ae` (Ngày kết thúc thực tế), `detail` (Công việc chi tiết).
- **`AppUser`:** `id`, `name`, `email`, `passwordHash`, `mustChangePassword`, `phone`, `department`, `role` (E, G, D, I, K), `pj` (mã các dự án được gán), `projectPermissions`, `folderPermissions`.
- **`FormItem`:** `id` (Mã hồ sơ), `bm` (Mã mẫu PL02), `pj` (Mã dự án), `title`, `loc` (Vị trí thi công), `st` (Trạng thái quy trình: -1 từ chối, 0 nháp, 1..n đang chờ duyệt cấp n, >n hoàn thành), `amt` (Giá trị đề nghị thanh toán nếu là BM 9.1), `res` (Kết luận), `std` (Quy chuẩn), `note`, `v` (Phiên bản), `by` (Người lập), `d` (Ngày lập), `log[]`, `attachments[]`, `approvalNotes[]`.
- **`SiteLog`:** `id` (LOG-xxx), `pj`, `d` (Ngày), `w` (Thời tiết), `crew` (Số lượng công nhân), `work` (Nội dung thi công), `issue` (Vướng mắc), `ok` (Xác nhận của TVGS), `attachments[]`.
- **`RiskItem`:** `id`, `pj`, `ty` ('Rủi ro' | 'Phát sinh'), `t` (Tiêu đề), `lv` ('Cao' | 'Trung bình' | 'Thấp'), `amt` (Chi phí phát sinh ước tính), `ow` (Người phụ trách), `st` (Trạng thái).
- **`AIDocument`:** `id` (DOC-xxx), `fileName`, `mimeType`, `sizeBytes`, `projectCode`, `folderId` (`hop_dong` | `thanh_toan` | `phap_ly` | `bao_cao_tuan` | `bao_cao_thang`), `bmCode`, `docCategory`, `summary`, `tags[]`, `confidence`, `classifiedBy`, `contentSnippet`, `uploadedBy`, `createdAt`, `blobId`, `driveFileId`.

---

## 3. Đánh giá Hạn chế của Mô hình Hiện tại

1. **Khóa bản ghi và Xung đột đồng bộ (Concurrency & Overwrite):**
   - Lưu trữ toàn bộ hệ thống trong một tệp JSON `PMSState` duy nhất đồng nghĩa với việc mọi thay đổi nhỏ (như sửa % tiến độ của 1 task) đều ghi đè toàn bộ `PMSState`.
   - Cơ chế Last-Writer-Wins (LWW) dựa trên `revision` sẽ làm mất dữ liệu của thiết bị khác nếu hai bên cùng ghi nhận thông tin độc lập khi ngoại tuyến.
2. **Kích thước Dữ liệu & Hiệu năng Bộ nhớ (Memory Footprint):**
   - Toàn bộ hồ sơ, nhật ký, rủi ro, lịch sử duyệt và danh sách dự án đều được giải mã và tải trực tiếp vào bộ nhớ RAM của trình duyệt.
   - Khi hệ thống có hàng ngàn hồ sơ và nhật ký sau nhiều năm triển khai, dung lượng JSON sẽ vượt quá ngưỡng tối ưu của trình duyệt di động, gây hiện tượng giật/lag hoặc tràn RAM.
3. **Thiếu Khóa Ngoại và Ràng Buộc Toàn Vẹn (Referential Integrity):**
   - Không có ràng buộc khóa ngoại (Foreign Keys) ở cấp cơ sở dữ liệu. Nếu xóa một dự án, code phải tự duyệt mảng để dọn dẹp các hồ sơ, nhật ký và rủi ro liên quan.
4. **Vấn đề An toàn Thông tin Người dùng (User Credentials in State):**
   - Mặc dù mật khẩu được băm PBKDF2, việc danh sách toàn bộ nhân sự và mã băm mật khẩu nằm chung trong `PMSState` là rủi ro về mặt kiến trúc nếu có người dùng trong hệ thống trích xuất RAM để tấn công dò mật khẩu ngoại tuyến (offline dictionary attack).

---

## 4. Thiết kế CSDL Quan hệ Mục tiêu (Enterprise Target Relational Schema)

Để chuyển đổi hệ thống sang nền tảng quản trị doanh nghiệp đa người dùng quy mô lớn (Enterprise Multi-Tenant / PostgreSQL / Cloud SQL), cấu trúc bảng chuẩn hóa (3NF) được thiết kế như sau:

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    USERS ||--o{ PROJECT_MEMBERS : assigned
    PROJECTS ||--|{ PROJECT_TASKS : contains
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--|{ PL02_FORMS : contains
    PROJECTS ||--|{ SITE_LOGS : contains
    PROJECTS ||--|{ RISKS : contains
    PROJECTS ||--o{ CONTRACTS : has
    CONTRACTS ||--o{ PAYMENTS : generates
    PL02_FORMS ||--|{ FORM_APPROVALS : tracks
    PL02_FORMS ||--o{ FORM_ATTACHMENTS : includes
    SITE_LOGS ||--o{ LOG_ATTACHMENTS : includes
    DOCUMENT_FOLDERS ||--|{ DOCUMENTS : contains
    DOCUMENTS ||--o| BLOBS_METADATA : references
    FORM_ATTACHMENTS ||--o| BLOBS_METADATA : references
    LOG_ATTACHMENTS ||--o| BLOBS_METADATA : references
```

### Chi tiết các Bảng CSDL Chuẩn hóa (PostgreSQL / SQL DDL)

#### 1. Bảng Người dùng & Phân quyền Hệ thống
```sql
-- 1. Bảng Người dùng
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(160) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    phone VARCHAR(30),
    department VARCHAR(120),
    role_code CHAR(1) NOT NULL CHECK (role_code IN ('I', 'D', 'G', 'E', 'K')),
    must_change_password BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Bảng Dự án Đầu tư
CREATE TABLE projects (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) UNIQUE NOT NULL, -- DA001, DA002...
    name VARCHAR(255) NOT NULL,
    investor VARCHAR(255),
    start_date DATE NOT NULL,
    tmdt NUMERIC(15, 3) NOT NULL CHECK (tmdt > 0), -- Tổng mức đầu tư (tỷ VNĐ)
    bud NUMERIC(15, 3) NOT NULL DEFAULT 0,         -- Dự toán
    hd NUMERIC(15, 3) NOT NULL DEFAULT 0,          -- Hợp đồng
    nt NUMERIC(15, 3) NOT NULL DEFAULT 0,          -- Nghiệm thu
    tt NUMERIC(15, 3) NOT NULL DEFAULT 0,          -- Thanh toán
    fc NUMERIC(15, 3) NOT NULL DEFAULT 0,          -- Dự báo chi phí
    status VARCHAR(30) DEFAULT 'in_progress',      -- in_progress, delayed, completed
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Bảng Thành viên & Ma trận Quyền Dự án
CREATE TABLE project_members (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    can_view BOOLEAN DEFAULT TRUE,
    can_edit BOOLEAN DEFAULT FALSE,
    can_delete BOOLEAN DEFAULT FALSE,
    UNIQUE (project_id, user_id)
);

-- 4. Bảng Hạng mục & Tiến độ Thi công (WBS)
CREATE TABLE project_tasks (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    plan_start DATE NOT NULL,
    plan_end DATE NOT NULL,
    actual_end DATE,
    progress_percent NUMERIC(5, 2) DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    detail TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
```

#### 2. Bảng Danh mục & Quy trình Hồ sơ PL02
```sql
-- 5. Bảng Hồ sơ Nghiệm thu PL02
CREATE TABLE pl02_forms (
    id VARCHAR(80) PRIMARY KEY, -- 3.2-DA001-001
    bm_code VARCHAR(20) NOT NULL,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    location VARCHAR(255),
    status_step INTEGER NOT NULL DEFAULT 0, -- -1: reject, 0: draft, 1..n: waiting, >n: approved
    amount NUMERIC(15, 3) DEFAULT 0,
    result VARCHAR(100),
    standard VARCHAR(255),
    note TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_by_user_id INTEGER REFERENCES users(id),
    form_date DATE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 6. Bảng Lịch sử & Ghi chú Phê duyệt Hồ sơ (Audit Trail)
CREATE TABLE form_approvals (
    id SERIAL PRIMARY KEY,
    form_id VARCHAR(80) REFERENCES pl02_forms(id) ON DELETE CASCADE,
    step_index INTEGER NOT NULL,
    role_code CHAR(1) NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('ok', 'back', 'no', 're')),
    note TEXT,
    actor_user_id INTEGER REFERENCES users(id),
    action_date DATE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 7. Bảng Tệp Nhị phân Độc lập (Blob Storage)
CREATE TABLE blobs_metadata (
    id VARCHAR(100) PRIMARY KEY, -- BLB-xxx
    channel_id VARCHAR(80) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT NOT NULL,
    storage_path TEXT NOT NULL,  -- Đường dẫn lưu trên Cloud Storage (GCS/S3) hoặc Disk
    sha256_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 8. Bảng Đính kèm Hồ sơ PL02
CREATE TABLE form_attachments (
    id VARCHAR(100) PRIMARY KEY,
    form_id VARCHAR(80) REFERENCES pl02_forms(id) ON DELETE CASCADE,
    blob_id VARCHAR(100) REFERENCES blobs_metadata(id) ON DELETE SET NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT NOT NULL,
    step_index INTEGER NOT NULL DEFAULT 0,
    uploaded_by_user_id INTEGER REFERENCES users(id),
    uploaded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
```

#### 3. Bảng Nhật ký, Rủi ro, Hợp đồng & Thanh toán
```sql
-- 9. Bảng Nhật ký Thi công Hiện trường
CREATE TABLE site_logs (
    id VARCHAR(80) PRIMARY KEY, -- LOG-001
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    log_date DATE NOT NULL,
    weather VARCHAR(100),
    crew_count INTEGER NOT NULL DEFAULT 0,
    work_description TEXT NOT NULL,
    issue_description TEXT,
    is_confirmed BOOLEAN DEFAULT FALSE,
    confirmed_by_user_id INTEGER REFERENCES users(id),
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 10. Bảng Đính kèm Nhật ký
CREATE TABLE log_attachments (
    id VARCHAR(100) PRIMARY KEY,
    log_id VARCHAR(80) REFERENCES site_logs(id) ON DELETE CASCADE,
    blob_id VARCHAR(100) REFERENCES blobs_metadata(id) ON DELETE SET NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT NOT NULL,
    uploaded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 11. Bảng Rủi ro & Phát sinh Chi phí
CREATE TABLE risks (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    risk_type VARCHAR(30) NOT NULL CHECK (risk_type IN ('Rủi ro', 'Phát sinh')),
    title VARCHAR(255) NOT NULL,
    severity_level VARCHAR(20) NOT NULL CHECK (severity_level IN ('Cao', 'Trung bình', 'Thấp')),
    cost_impact NUMERIC(15, 3) DEFAULT 0,
    owner_name VARCHAR(120),
    status VARCHAR(50) NOT NULL DEFAULT 'Chưa xử lý',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMPTZ
);

-- 12. Bảng Quản lý Hợp đồng Chuyên sâu
CREATE TABLE contracts (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    contract_number VARCHAR(100) UNIQUE NOT NULL,
    contractor_name VARCHAR(255) NOT NULL,
    package_name VARCHAR(255) NOT NULL,
    signed_date DATE NOT NULL,
    original_value NUMERIC(15, 3) NOT NULL,
    adjusted_value NUMERIC(15, 3) NOT NULL,
    guarantee_amount NUMERIC(15, 3) DEFAULT 0,
    warranty_months INTEGER DEFAULT 12,
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 13. Bảng Quản lý Đợt Thanh toán
CREATE TABLE payments (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    contract_id INTEGER REFERENCES contracts(id) ON DELETE CASCADE,
    payment_number INTEGER NOT NULL,
    stage_description VARCHAR(255) NOT NULL,
    requested_amount NUMERIC(15, 3) NOT NULL,
    approved_amount NUMERIC(15, 3) NOT NULL,
    paid_date DATE,
    form_id VARCHAR(80) REFERENCES pl02_forms(id) ON DELETE SET NULL,
    status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 14. Bảng Thư mục & Tài liệu Phân loại AI
CREATE TABLE documents (
    id VARCHAR(100) PRIMARY KEY, -- DOC-xxx
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    folder_id VARCHAR(50) NOT NULL CHECK (folder_id IN ('hop_dong', 'thanh_toan', 'phap_ly', 'bao_cao_tuan', 'bao_cao_thang')),
    bm_code VARCHAR(20),
    doc_category VARCHAR(120),
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT NOT NULL,
    blob_id VARCHAR(100) REFERENCES blobs_metadata(id) ON DELETE SET NULL,
    drive_file_id VARCHAR(120),
    summary TEXT,
    tags TEXT[],
    confidence INTEGER DEFAULT 100,
    classified_by VARCHAR(50) DEFAULT 'gemini-ai',
    uploaded_by_user_id INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 15. Bảng Phân quyền Thư mục Tài liệu
CREATE TABLE folder_permissions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    folder_id VARCHAR(50) NOT NULL,
    can_view BOOLEAN DEFAULT TRUE,
    can_download BOOLEAN DEFAULT TRUE,
    UNIQUE (user_id, folder_id)
);
```

---

## 5. Chiến lược Chuyển đổi Dữ liệu (Data Migration Strategy)

Khi chuyển đổi từ kho lưu trữ JSON hiện tại sang CSDL quan hệ:
1. **Script xuất tự động (Extractor):** Viết script đọc trực tiếp bản ghi `PMSState` từ IndexedDB hoặc tệp `relay-channels.json`.
2. **Quy trình Ánh xạ (ETL Pipeline):**
   - Bảng `users`: Di chuyển từ mảng `state.users`. Chuyển đổi ID số nguyên hiện tại sang khóa chính `users.id`, giữ nguyên `password_hash` chuẩn `v2$100000$...` để người dùng không phải đổi lại mật khẩu.
   - Bảng `projects` & `project_tasks`: Tách mảng lồng nhau `p.tasks` thành bảng quan hệ con `project_tasks` có khóa ngoại `project_id`.
   - Bảng `pl02_forms`: Tách mảng `attachments` sang `form_attachments` và `approvalNotes` sang `form_approvals`.
   - Bảng `documents`: Di chuyển metadata tài liệu, đối chiếu `blobId` sang bảng `blobs_metadata`.
3. **Chiến lược Zero-Downtime:**
   - Trong giai đoạn chuyển tiếp, Client vẫn hỗ trợ đọc từ Offline IndexedDB và đồng bộ 2 chiều (Bidirectional Sync) thông qua REST API mới của Backend.

---

## 6. Chính sách Sao lưu & Khôi phục Thảm họa (Backup & Disaster Recovery)

1. **Point-In-Time Recovery (PITR):** Đối với CSDL PostgreSQL mục tiêu, kích hoạt cơ chế ghi nhật ký WAL (Write-Ahead Logging) cho phép khôi phục chính xác về bất kỳ giây nào trong vòng 30 ngày.
2. **Bản Snapshot Định kỳ (Daily Snapshots):** Tự động sao lưu toàn bộ cơ sở dữ liệu vào 02:00 sáng hàng ngày, nén tệp bằng GZIP và đẩy sang Google Cloud Storage (GCS Bucket) có khóa chống xóa (Object Retention Policy).
3. **Sao lưu Tệp nhị phân (Blob Storage Replication):** Kho tệp nhị phân `blobs/` được cấu hình Multi-Region Bucket, đảm bảo tính sẵn sàng 99.999999999% (11 số 9) ngay cả khi một trung tâm dữ liệu gặp sự cố.
