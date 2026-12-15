# SYSTEM_ARCHITECTURE — Kiến trúc Hệ thống PMS

> **Tài liệu Thiết kế Kiến trúc Hệ thống (System Architecture Document - SAD)**  
> **Dự án:** PMS – Quản trị đầu tư & dự án xây dựng  
> **Kiến trúc sư:** Senior Software Architect  
> **Môi trường vận hành:** Google Antigravity & Node.js 22/26 LTS  

---

## 1. Mô hình Kiến trúc Tổng thể (High-Level Architecture)

Hệ thống PMS được xây dựng theo mô hình **Offline-First Hybrid Architecture**:
- **Tầng Client (Frontend):** Ứng dụng Single Page Application (SPA) phát triển trên nền **React 19, TypeScript, Vite 8 và Tailwind CSS v4**, đóng gói khả năng hoạt động như một **Progressive Web App (PWA)** độc lập với Service Worker Workbox. Client giữ vai trò là **Source of Truth** trong mô hình ngoại tuyến, mã hóa toàn bộ dữ liệu trước khi lưu vào IndexedDB cục bộ hoặc gửi qua mạng.
- **Tầng Server (Backend Relay & AI Gateway):** Máy chủ **Node.js Express** đóng vai trò là trạm trung chuyển dữ liệu mã hóa mù (**Zero-Knowledge E2EE Relay**), lưu trữ tệp nhị phân phân tán (**Blob Offload Storage**), quản lý phiên làm việc HMAC-SHA256 và làm proxy bảo mật cho các dịch vụ **Google Gemini AI**.
- **Tầng Cloud Backup & AI Engine:** Kết nối trực tiếp đến **Google Gemini API** (thông qua SDK chính thức `@google/genai`) và **Google Drive API v3** (thông qua Firebase Authentication OAuth2) để sao lưu đám mây bền vững.

```mermaid
flowchart TB
    subgraph ClientLayer ["1. TẦNG THIẾT BỊ NGƯỜI DÙNG (Browser / Mobile PWA)"]
        UI["UI Views & Modals\n(React 19 + Tailwind v4 + Lucide)"]
        Engine["Core Business & RBAC Engine\n(pmsEngine.ts)"]
        Crypto["Zero-Knowledge Crypto Vault\n(AES-256-GCM + PBKDF2)"]
        IDB[("Client Local Storage\nIndexedDB v2: pms_e2ee_vault_db\n(vault, outbox, meta, blobs)")]
        SW["Service Worker (Workbox PWA)\nCache First Assets & Fonts"]
        
        UI --> Engine
        Engine --> Crypto
        Crypto <--> IDB
        UI <--> SW
    end

    subgraph ServerLayer ["2. TẦNG MÁY CHỦ TRUNG GIAO (Node.js Express Backend)"]
        direction TB
        AuthMid["Security & Session Middleware\n(X-PMS-Auth + X-PMS-Channel-Auth + CORS)"]
        SyncRelay["E2EE Sync Relay Engine\n(SSE Stream + Push/Latest API)"]
        BlobStore["Durable Encrypted Blob Store\n(500 MB Quota per Channel)"]
        AiProxy["Gemini AI Gateway\n(Rate Limit 45 req/min)"]
        ZipPacker["Project ZIP Exporter\n(Restricted to Role 'I')"]
        DiskData[("Local File Persistence\nPMS_DATA_DIR (.pms-data/)\n(relay-channels.json, blobs/, .session-secret)")]
        
        AuthMid --> SyncRelay
        AuthMid --> BlobStore
        AuthMid --> AiProxy
        AuthMid --> ZipPacker
        SyncRelay <--> DiskData
        BlobStore <--> DiskData
    end

    subgraph CloudLayer ["3. TẦNG DỊCH VỤ ĐÁM MÂY (Google Ecosystem)"]
        GeminiAI["Google Gemini Generative AI\n(gemini-4-hydrogen / flash-lite)"]
        DriveAPI["Google Drive REST API v3\n(appDataFolder & User Backup Folder)"]
        FirebaseAuth["Firebase Auth Service\n(Google OAuth Popup Token)"]
    end

    %% Giao tiếp giữa các tầng
    ClientLayer -- "HTTPS / WSS / SSE\n(Bearer X-PMS-Auth, Channel-Auth)" --> AuthMid
    ClientLayer -- "OAuth2 Access Token (In-memory)" --> DriveAPI
    ClientLayer -- "SignInWithPopup (Drive Scopes)" --> FirebaseAuth
    AiProxy -- "REST HTTPS (GEMINI_API_KEY)" --> GeminiAI
```

---

## 2. Kiến trúc Bảo mật & Quản lý Phiên (Security Architecture)

Hệ thống triển khai mô hình bảo mật nhiều tầng (**Defense in Depth**), kết hợp giữa mật mã học đầu cuối (E2EE) và kiểm soát truy cập dựa trên vai trò (RBAC):

```mermaid
flowchart LR
    subgraph AuthPipeline ["Quy trình Xác thực & Quản lý Phiên"]
        A[Người dùng nhập Email & Mật khẩu] --> B{authEngine: verifyUserPassword}
        B -- Hợp lệ --> C[Client gọi POST /api/auth/session]
        C --> D[Server kiểm tra X-PMS-Channel-Auth]
        D --> E[Server ký Token HMAC-SHA256\nTTL = 24 giờ]
        E --> F[Client lưu token vào sessionStorage]
        F --> G[Mọi request /api/* kèm header X-PMS-Auth]
    end
```

### 2.1. Mã hóa Dữ liệu Đầu cuối (Zero-Knowledge E2EE Vault)
- **Thuật toán chính:** `AES-256-GCM` (Galois/Counter Mode) đảm bảo đồng thời tính **bảo mật (Confidentiality)** và tính **toàn vẹn (Integrity)** thông qua mã xác thực (Authentication Tag 128-bit).
- **Hàm dẫn xuất khóa (KDF):** `PBKDF2-SHA256` với `100.000` vòng lặp (iterations) và muối ngẫu nhiên (`salt` 16 bytes) theo khuyến nghị của NIST.
- **Mã kiểm tra toàn vẹn:** `SHA-256` digest được đính kèm vào mỗi gói `EncryptedEnvelope` để kiểm tra thay đổi phiên bản.
- **Cơ chế Fallback Pure TypeScript:** Đối với các thiết bị di động truy cập qua mạng nội bộ LAN HTTP (nơi trình duyệt chặn `window.crypto.subtle` do không phải Secure Context), hệ thống kích hoạt bộ mã hóa thuần TypeScript tự viết trong `cryptoVault.ts` đạt độ tương thích bit-to-bit hoàn hảo với chuẩn WebCrypto.

### 2.2. Xác thực Người dùng & Phiên làm việc (Session Management)
- **Băm mật khẩu người dùng:** `authEngine.ts` áp dụng cơ chế băm `v2$100000$saltHex$digestHex` (PBKDF2-SHA256 100k rounds) kết hợp hàm so sánh chuỗi đẳng thời gian (`constantTimeStringEqual`) chống tấn công Timing Attack.
- **Token phiên Backend:** Token cấu trúc `<payloadB64>.<sigB64>` được ký bằng HMAC-SHA256 với khóa bí mật `SESSION_SECRET` (tự sinh 32 bytes ngẫu nhiên hoặc lấy từ `PMS_SESSION_SECRET`). Token chứa `userId`, `email`, `role`, `channelId`, `exp` (thời hạn 24 giờ).
- **Lưu trữ phiên an toàn:** Client lưu token trong `sessionStorage` (tự động xóa khi đóng tab, không bị lộ vĩnh viễn như `localStorage`).

### 2.3. Ma trận Phân quyền Đa tầng (Dual-Layer RBAC)
1. **Phân quyền theo Vai trò nghiệp vụ (Role-Based):**
   - Giám đốc đầu tư (`I`): Toàn quyền cấu hình, tạo dự án, phân quyền, duyệt quyết toán, xuất mã nguồn.
   - Giám đốc dự án (`D`): Quản lý dự án phụ trách, phê duyệt tiến độ, chi phí, hồ sơ PL02 giai đoạn 2.
   - Tư vấn giám sát (`G`): Duyệt hồ sơ kỹ thuật PL02, xác nhận nhật ký hiện trường.
   - Kỹ sư hiện trường (`E`): Lập biên bản, ghi nhật ký, cập nhật % thi công.
   - Kế toán (`K`): Duyệt hồ sơ thanh toán BM 9.1, theo dõi giải ngân.
2. **Phân quyền Ma trận Dự án & Thư mục (Granular Matrix):**
   - `projectPermissions`: Bật/tắt chi tiết quyền `view`, `edit`, `delete` theo từng dự án cụ thể cho từng nhân sự.
   - `folderPermissions`: Bật/tắt chi tiết quyền `view`, `download` cho từng người dùng trên 5 thư mục tài liệu (`hop_dong`, `thanh_toan`, `phap_ly`, `bao_cao_tuan`, `bao_cao_thang`).

---

## 3. Kiến trúc Đồng bộ Thời gian thực & Tách tệp (Sync & Blob Architecture)

```mermaid
sequenceDiagram
    autonumber
    actor User as Kỹ sư / Giám đốc
    participant App as PMS App (Client)
    participant IDB as IndexedDB v2 (Vault & Blobs)
    participant Relay as Express Server (Relay & Blobs)
    participant Peer as Thiết bị khác (Mobile/PC)

    User->>App: Cập nhật Tiến độ / Lập hồ sơ PL02
    App->>App: Kiểm tra RBAC (pmsEngine)
    alt Tệp đính kèm > 32 KB
        App->>App: Tách tệp ra Blob riêng (makeBlobId)
        App->>IDB: Lưu Blob mã hóa vào store 'blobs'
        App->>Relay: PUT /api/blobs/:channelId/:blobId (X-PMS-Channel-Auth)
        Relay-->>App: Lưu tệp vào .pms-data/blobs/ (200 OK)
    end
    App->>App: Mã hóa PMSState thành EncryptedEnvelope (AES-256-GCM)
    App->>IDB: Lưu trạng thái vào store 'vault'
    App->>Relay: POST /api/sync/push (Channel Auth, rev + 1)
    Relay->>Relay: Ghi vào relay-channels.json
    Relay-->>Peer: Broadcast sự kiện qua SSE Stream (/api/sync/stream)
    Peer->>Peer: Giải mã Envelope, cập nhật State & UI
```

### 3.1. Kênh Đồng bộ Thời gian thực (SSE Stream Relay)
- Endpoint `/api/sync/stream?channelId=...` duy trì kết nối Server-Sent Events (SSE) liên tục với heartbeat ping mỗi 25 giây.
- Khi có thay đổi từ một thiết bị, gói `EncryptedEnvelope` mới nhất lập tức được broadcast đến toàn bộ thiết bị đang mở cùng kênh E2EE.
- Client có cơ chế Polling dự phòng 15 giây khi tab kích hoạt lại hoặc sau khi mất mạng, đảm bảo không bỏ sót dữ liệu.
- Kênh giao tiếp đa tab nội bộ máy tính thông qua `BroadcastChannel('pms_e2ee_sync')`, phản hồi tức thời giữa các tab mà không cần qua mạng.

### 3.2. Cơ chế Tách Tệp Lớn (E2EE Blob Offload Storage)
- Nhằm tránh làm phình gói dữ liệu `PMSState` (dẫn đến nghẽn mạng và sập bộ nhớ trình duyệt khi JSON hóa), mọi tệp đính kèm hoặc tài liệu có dung lượng `> 32 KB` tự động được bóc tách khỏi state.
- Tệp được mã hóa độc lập và gán mã định danh `BLB-*`, lưu trữ tại store `blobs` trong IndexedDB và đẩy lên máy chủ tại `/api/blobs/:channelId/:blobId`.
- Trong `PMSState`, đối tượng chỉ lưu `blobId` tham chiếu cùng dung lượng và tên tệp. Khi người dùng bấm xem hoặc tải về, hàm `resolveBlobDataUrl` sẽ tải blob mã hóa và giải mã tức thời.

### 3.3. Hàng đợi Ngoại tuyến (Offline Outbox Queue)
- Khi thiết bị ngoại tuyến (`isOnline === false`), các đột biến dữ liệu được đẩy vào store `outbox`, tệp nhị phân được lưu vào `blob_outbox`.
- Ngay khi phát hiện mạng phục hồi (`window.addEventListener('online')`), hàm `flushBlobOutbox` và luồng đồng bộ sẽ tự động đẩy toàn bộ hàng đợi lên server mà không đòi hỏi thao tác thủ công từ người dùng.

---

## 4. Kiến trúc Tích hợp Trí tuệ Nhân tạo Gemini AI

```mermaid
flowchart TD
    Client["Client App (AIDocuments / Dashboard / Search)"]
    Proxy["Backend API Proxy (/api/ai/*)\n[Session Auth + Rate Limit 45 req/min]"]
    Gemini["Google GenAI SDK (Official @google/genai)"]

    Client -- "POST /api/ai/classify-file" --> Proxy
    Client -- "POST /api/ai/contextual-search" --> Proxy
    Client -- "POST /api/ai/chat (SSE)" --> Proxy

    Proxy --> Gemini
    Gemini -- "Structured JSON (PL02 Schema)" --> Proxy
    Gemini -- "Semantic Matches & Insights" --> Proxy
    Gemini -- "Server-Sent Events Stream" --> Proxy

    Proxy -- "JSON Result" --> Client
    Proxy -- "SSE Stream (data: delta)" --> Client
```

1. **Proxy Bảo mật Phía Server:** Toàn bộ lệnh gọi đến Google Gemini API được thực hiện từ máy chủ Express (`server.ts`). `GEMINI_API_KEY` được bảo vệ tuyệt đối ở backend, không bao giờ lộ ra trình duyệt.
2. **Kiểm soát Tần suất (Rate Limiting):** Middleware `checkAiRateLimit` giới hạn tối đa `45 yêu cầu / phút` trên mỗi IP, ngăn chặn tình trạng cạn kiệt quota hoặc tấn công từ chối dịch vụ.
3. **Phân loại Tài liệu Đa phương thức (Multimodal Document Classification):**
   - Hỗ trợ phân tích văn bản (`.txt, .csv, .json`) và tệp hình ảnh/PDF nhúng base64 (`<= 12 MB`).
   - Sử dụng `responseSchema` ép kiểu dữ liệu trả về theo đúng định dạng JSON: `bmCode`, `projectCode`, `docCategory`, `summary`, `tags`, `confidence`.
4. **Trợ lý Ảo Streaming Đa vòng (Multi-Turn Chatbot):**
   - Sử dụng endpoint `/api/ai/chat` với kỹ thuật Server-Sent Events (SSE). Client nhận từng token phản hồi (`delta`) mượt mà theo thời gian thực.
   - Tích hợp System Instruction chuyên sâu phản ánh dữ liệu dự án thực tế và phân quyền của tài khoản hiện hành.

---

## 5. Kiến trúc Tích hợp Google Drive

- **Xác thực OAuth2 qua Firebase Popup:** Client mở popup Google SignIn thông qua Firebase Auth Web SDK với phạm vi truy cập:
  - `https://www.googleapis.com/auth/drive.appdata` (truy cập thư mục ứng dụng ẩn).
  - `https://www.googleapis.com/auth/drive.file` (truy cập các file do chính ứng dụng tạo ra).
- **Lưu trữ mã truy cập an toàn:** Access token Google Drive được lưu giữ **duy nhất trong bộ nhớ RAM** (`cachedAccessToken` trong `googleDriveAuth.ts`), hoàn toàn không lưu vào `localStorage` hay `sessionStorage`.
- **Cơ chế Đồng bộ Kép trên Drive:**
  1. **Đồng bộ ngầm tự động (Sync):** Lưu tệp `pms-e2ee-sync-v1.enc.json` vào `appDataFolder` ẩn. Tệp này được tự động cập nhật sau mỗi thao tác ghi dữ liệu (debounce 1.2 giây).
  2. **Bản sao lưu có cấu trúc (Backups):** Lưu các snapshot có gắn mốc thời gian vào thư mục hiển thị `PMS E2EE Backups` trên Google Drive người dùng, cho phép khôi phục bất cứ lúc nào.

---

## 6. Đánh giá Khả năng Mở rộng & Lộ trình Nâng cấp Doanh nghiệp

### Đánh giá hiện trạng:
- **Ưu điểm vượt trội:**
  - Hoạt động ngoại tuyến 100% không phụ thuộc Internet;
  - Bảo mật tối đa với Zero-Knowledge E2EE (kể cả quản trị viên máy chủ cũng không đọc được nội dung hồ sơ/dự án);
  - Chi phí vận hành hạ tầng gần như bằng 0 (chạy được trên máy chủ cấu hình tối thiểu, không cần cụm database đắt tiền ban đầu).
- **Hạn chế kỹ thuật cần giải quyết khi quy mô dự án mở rộng:**
  - Mô hình đồng bộ **Last-Writer-Wins (LWW) trên toàn bộ Snapshot** tiềm ẩn nguy cơ ghi đè dữ liệu khi nhiều kỹ sư cùng cập nhật đồng thời ở các công trường khác nhau.
  - Thông tin người dùng (`users`) nằm chung trong kho dữ liệu E2EE khiến việc phân tán quyền hạn cấp server bị giới hạn.

### Lộ trình Kiến trúc Mục tiêu (Enterprise Target Architecture):
1. **Giai đoạn 1 (Hiện tại):** Duy trì kiến trúc E2EE Local Vault + Express Relay để đảm bảo tính ổn định và bảo mật trên môi trường Google Antigravity.
2. **Giai đoạn 2 (Chuẩn hóa CSDL):** Tách danh mục Người dùng và Xác thực sang CSDL quan hệ độc lập (PostgreSQL / Cloud SQL / Supabase), chuyển việc kiểm tra RBAC lên API Gateway.
3. **Giai đoạn 3 (Đồng bộ hạt mịn - Delta Sync):** Nâng cấp cơ chế đồng bộ từ toàn bộ Snapshot sang đồng bộ theo từng thực thể (Entity-level Delta Sync) với mốc phiên bản logic (Vector Clock), loại bỏ hoàn toàn rủi ro xung đột Last-Writer-Wins.
