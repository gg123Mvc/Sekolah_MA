# 🎓 Sistem SPMB — MA Bina Cendekia Cirebon

Aplikasi web modern untuk proses **Penerimaan Murid Baru (SPMB)** Madrasah Aliyah Bina Cendekia Cirebon, dilengkapi dengan Multi-Step Form, Dashboard Admin, dan **AI Agent Chatbot MAIRA** (Mode Direct & n8n).

## 📋 Daftar Isi

- [Fitur Utama](#fitur-utama)
- [Teknologi](#teknologi)
- [Struktur Proyek](#struktur-proyek)
- [Setup & Instalasi](#setup--instalasi)
- [Konfigurasi .env](#konfigurasi-env)
- [API Documentation](#api-documentation)
- [Database](#database)
- [AI Agent MAIRA](#ai-agent-maira)
- [Troubleshooting](#troubleshooting)

---

## ✨ Fitur Utama

### 🖥️ Frontend
- ✅ Multi-Step Form pendaftaran (7 langkah) dengan Progress Indicator
- ✅ Auto-Save Form Data setiap 3 detik
- ✅ Validasi real-time per field
- ✅ File Upload dengan Drag & Drop + Preview Dokumen
- ✅ Responsive Design (Mobile, Tablet, Desktop)
- ✅ Dashboard Calon Siswa — cek status & dokumen
- ✅ Peta jarak sekolah asal (Leaflet + GPS)
- ✅ AI Agent Floating Chat (MAIRA)

### ⚙️ Backend
- ✅ RESTful API dengan Express.js
- ✅ Autentikasi JWT (calon siswa & admin)
- ✅ Password Hashing dengan bcryptjs
- ✅ File Upload via Multer
- ✅ Enkripsi API Key AI (AES-256-GCM)
- ✅ CORS & SSRF Protection
- ✅ Input Validation (express-validator)
- ✅ Supabase (PostgreSQL) sebagai database

### 🤖 AI Agent MAIRA
- ✅ **Mode Direct** — Groq / OpenAI / Gemini / OpenRouter (dipilih dari Admin)
- ✅ **Mode n8n** — Webhook ke workflow n8n eksternal
- ✅ Fast-Path Interceptor: cek kelulusan (SPMB-xxx), tiket pengaduan (CMP-xxx), jumlah pendaftar
- ✅ Knowledge Base yang dapat diedit Admin
- ✅ Pengaturan chatbot (provider, model, API key) dari Dashboard Admin
- ✅ Chat History per sesi pengguna
- ✅ Welcome Message otomatis

### 🛡️ Dashboard Admin
- ✅ Login admin terpisah
- ✅ Data seluruh pendaftar + ubah status seleksi
- ✅ Verifikasi dokumen & catatan revisi
- ✅ Kelola Knowledge Base chatbot
- ✅ Kelola Pengumuman SPMB
- ✅ Pengaturan Chatbot (mode, provider, API key, URL n8n)
- ✅ Kelola Pengaduan (Complaints)

---

## 🛠 Teknologi

### Frontend
| Paket | Versi | Kegunaan |
|-------|-------|----------|
| React | ^18.2.0 | UI Library |
| Vite | ^5.0.0 | Build Tool |
| Tailwind CSS | ^3.3.6 | Styling |
| Zustand | ^4.4.1 | State Management |
| Axios | ^1.6.2 | HTTP Client |
| React Router DOM | ^6.20.0 | Routing |
| React Hot Toast | ^2.4.1 | Notifikasi |
| React Icons | ^4.12.0 | Ikon |
| React Markdown | ^10.1.0 | Render markdown respons AI |
| Leaflet | ^1.9.4 | Peta jarak sekolah |
| @supabase/supabase-js | ^2.117.3 | Supabase client |

### Backend
| Paket | Versi | Kegunaan |
|-------|-------|----------|
| Node.js | v18+ | Runtime |
| Express.js | ^4.18.2 | Web Framework |
| @supabase/supabase-js | ^2.117.3 | Database (PostgreSQL) |
| jsonwebtoken | ^9.0.2 | Autentikasi JWT |
| bcryptjs | ^2.4.3 | Hash password |
| multer | ^1.4.5-lts.1 | File upload |
| axios | ^1.6.2 | HTTP Client (AI API) |
| uuid | ^9.0.1 | Generate session ID |
| express-validator | ^7.0.0 | Validasi input |

### Database
- **Supabase** (PostgreSQL) — hosted cloud

---

## 📁 Struktur Proyek

```
Sekolah_MA/
├── api/
│   └── index.js                  # Entry point untuk Vercel serverless
├── backend/
│   ├── migrations/
│   │   └── 01_chatbot_settings_and_logs.sql
│   ├── src/
│   │   ├── config/
│   │   │   └── database.js       # Koneksi Supabase
│   │   ├── controllers/
│   │   │   ├── adminController.js
│   │   │   ├── aiAgentController.js    # MAIRA AI + Fast-Path Interceptor
│   │   │   ├── authController.js
│   │   │   ├── chatbotSettingsController.js
│   │   │   ├── complaintsController.js
│   │   │   ├── dashboardController.js
│   │   │   ├── documentController.js
│   │   │   ├── formController.js
│   │   │   └── knowledgeBaseController.js
│   │   ├── middleware/
│   │   │   ├── auth.js           # JWT middleware
│   │   │   └── upload.js         # Multer config
│   │   ├── models/
│   │   │   ├── chatbotSettingsModel.js
│   │   │   └── knowledgeBaseModel.js
│   │   ├── routes/
│   │   │   ├── adminRoutes.js
│   │   │   ├── aiAgentRoutes.js
│   │   │   ├── authRoutes.js
│   │   │   ├── chatbotSettingsRoutes.js
│   │   │   ├── dashboardRoutes.js
│   │   │   ├── documentRoutes.js
│   │   │   ├── formRoutes.js
│   │   │   └── knowledgeBaseRoutes.js
│   │   ├── utils/
│   │   │   ├── encryption.js     # AES-256-GCM untuk API key AI
│   │   │   ├── errors.js
│   │   │   ├── jwt.js
│   │   │   ├── ssrfProtection.js # Validasi URL webhook n8n
│   │   │   └── validators.js
│   │   └── server.js
│   ├── uploads/                  # File dokumen pendaftar
│   ├── database.sql
│   ├── dummy_data.sql
│   ├── setup_complaint_logs.js
│   ├── package.json
│   └── .env
│
├── frontend/
│   ├── public/
│   │   ├── logo_ma.jpg
│   │   └── logo_ma_round.png
│   ├── src/
│   │   ├── components/
│   │   │   ├── Admin/
│   │   │   │   ├── AdminDashboard.jsx
│   │   │   │   ├── AdminLogin.jsx
│   │   │   │   ├── ChatbotSettingsTab.jsx
│   │   │   │   ├── ComplaintsTab.jsx
│   │   │   │   └── KnowledgeBase.jsx
│   │   │   ├── Common/
│   │   │   │   ├── AIAgentChat.jsx   # Widget chat MAIRA
│   │   │   │   ├── DistanceChecker.jsx
│   │   │   │   └── RouteMap.jsx
│   │   │   └── FormSPMB/
│   │   │       ├── StepIndicator.jsx
│   │   │       ├── Step1Registration.jsx
│   │   │       ├── Step2PersonalData.jsx
│   │   │       ├── Step3ParentData.jsx
│   │   │       ├── Step4SchoolData.jsx
│   │   │       ├── Step5UploadDocuments.jsx
│   │   │       ├── Step6ReviewConfirmation.jsx
│   │   │       └── Step7SuccessPage.jsx
│   │   ├── context/
│   │   │   └── store.js          # Zustand stores
│   │   ├── pages/
│   │   │   ├── LandingPage.jsx
│   │   │   └── LoginPage.jsx
│   │   ├── styles/
│   │   │   └── index.css
│   │   ├── utils/
│   │   │   ├── api.js
│   │   │   ├── routingService.js
│   │   │   ├── supabase.js
│   │   │   └── validation.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── vite.config.js
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   └── package.json
│
├── vercel.json
├── package.json
└── logo_ma.jpg
```

---

## 🚀 Setup & Instalasi

### Prerequisites
- Node.js **v18+** & npm
- Akun [Supabase](https://supabase.com) (database sudah cloud)
- API Key salah satu provider AI: Groq, OpenAI, Gemini, atau OpenRouter
- Git

### 1️⃣ Clone Repository

```bash
git clone <repo-url>
cd Sekolah_MA
```

### 2️⃣ Backend Setup

```bash
cd backend
npm install
cp .env.example .env
# Edit .env dengan konfigurasi Anda (lihat bagian Konfigurasi .env)
npm run dev
# Server berjalan di http://localhost:5000
```

### 3️⃣ Frontend Setup

```bash
cd frontend
npm install
# Buat file .env di folder frontend
npm run dev
# Frontend berjalan di http://localhost:5173
```

### 4️⃣ Build Production

```bash
cd frontend
npm run build
# Output: frontend/dist/

cd backend
npm run start
```

---

## ⚙️ Konfigurasi .env

### Backend (`backend/.env`)

```env
# Server
PORT=5000
NODE_ENV=development

# JWT
JWT_SECRET=ganti_dengan_secret_panjang_dan_acak
JWT_EXPIRY=7d

# File Upload
MAX_FILE_SIZE=5242880
UPLOAD_FOLDER=./uploads

# Frontend URL (untuk CORS)
FRONTEND_URL=http://localhost:5173

# Supabase (Database)
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_KEY=your_supabase_service_role_key

# Koordinat sekolah (fitur hitung jarak)
SCHOOL_LAT=-6.8133266
SCHOOL_LON=108.6177609
SCHOOL_NAME=MA Bina Cendekia
SCHOOL_ADDRESS=Jl. Raya Madrasah No. 123, Jawa Barat

# SSRF: izinkan localhost untuk webhook n8n lokal (development)
ALLOW_LOCAL_WEBHOOK=true
```

> **Catatan:** API Key AI Provider **tidak** diisi di .env — dikonfigurasi melalui Dashboard Admin dan disimpan terenkripsi di database.

### Frontend (`frontend/.env`)

```env
VITE_API_URL=http://localhost:5000/api
VITE_APP_NAME=SPMB MA Bina Cendekia
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

---

## 📖 Alur Pendaftaran (Calon Siswa)

1. **Step 1 — Registrasi Akun**: Nama, Email, WhatsApp, Password → Token JWT
2. **Step 2 — Data Pribadi**: NISN, NIK, Nama, Gender, TTL, Agama, Alamat (Auto-save 3 detik)
3. **Step 3 — Data Orang Tua**: Data Ayah, Ibu, Wali, Penghasilan
4. **Step 4 — Data Sekolah Asal**: Nama, NPSN, Alamat, Tahun Lulus, Jurusan pilihan
5. **Step 5 — Upload Dokumen**: Pas Foto, KK, Akta Lahir, Raport, SKL/Ijazah (Drag & Drop)
6. **Step 6 — Review & Konfirmasi**: Cek ulang semua data, pernyataan kebenaran
7. **Step 7 — Sukses**: Nomor Registrasi `SPMB-2026-xxx` diterbitkan

---

## 🔌 API Documentation

### Authentication

```http
POST /api/auth/register        # Daftar akun calon siswa
POST /api/auth/login           # Login calon siswa
GET  /api/auth/me              # Data user aktif (Bearer token)
```

### Form Data

```http
POST /api/form/personal-data   # Simpan data pribadi
GET  /api/form/personal-data   # Ambil data pribadi
POST /api/form/parent-data     # Simpan data orang tua
POST /api/form/school-data     # Simpan data sekolah asal
GET  /api/form/school-data     # Ambil data sekolah
```

### Dokumen

```http
POST /api/documents/upload     # Upload file (multipart/form-data)
GET  /api/documents/list       # Daftar dokumen terupload
POST /api/documents/submit     # Submit pendaftaran final
```

### AI Agent (MAIRA)

```http
POST /api/ai-agent/message     # Kirim pesan ke MAIRA AI
GET  /api/ai-agent/history     # Riwayat chat per sesi
```

**Payload kirim pesan:**
```json
{
  "message": "Cek SPMB-2026-005",
  "sessionId": "uuid-sesi",
  "mode": "direct"
}
```

### Admin

```http
GET  /api/admin/applicants            # Daftar semua pendaftar
PUT  /api/admin/applicants/:id/status # Update status seleksi
GET  /api/admin/announcements         # Daftar pengumuman
POST /api/admin/announcements         # Buat pengumuman
```

### Knowledge Base

```http
GET  /api/knowledge-base       # Daftar konten KB
POST /api/knowledge-base       # Tambah konten
PUT  /api/knowledge-base/:id   # Edit konten
DELETE /api/knowledge-base/:id # Hapus konten
```

### Chatbot Settings

```http
GET  /api/chatbot-settings            # Ambil pengaturan chatbot
PUT  /api/chatbot-settings            # Update pengaturan (mode, provider, model, API key)
POST /api/chatbot-settings/test       # Tes koneksi AI provider
```

### Complaints (Pengaduan)

```http
POST /api/complaints           # Buat tiket pengaduan (CMP-xxx)
GET  /api/complaints/:ticket   # Cek status tiket
```

---

## 🗄 Database

### Tabel Supabase

| Tabel | Deskripsi |
|-------|-----------|
| `users` | Akun pendaftar, nomor registrasi (`SPMB-2026-xxx`), status seleksi |
| `personal_data` | NISN, nama lengkap, TTL, alamat, NIK |
| `parent_data` | Data ayah, ibu, wali, penghasilan |
| `school_data` | Sekolah asal, NPSN, jurusan pilihan |
| `documents` | File dokumen (URL, tipe, status verifikasi) |
| `revision_notes` | Catatan revisi dari admin |
| `admin_users` | Akun admin + role |
| `chat_history` | Riwayat percakapan MAIRA per sesi |
| `announcements` | Pengumuman SPMB |
| `knowledge_base` | Konten FAQ untuk sistem prompt AI |
| `complaints` | Tiket pengaduan (`CMP-2026-xxx`) |
| `chatbot_settings` | Provider AI, model, API key (terenkripsi AES-256-GCM), mode |

### Relasi

```
users (1) ─── (1) personal_data
         ├─── (1) parent_data
         ├─── (1) school_data
         ├─── (N) documents
         ├─── (N) revision_notes
         ├─── (N) complaints
         └─── (N) chat_history
```

---

## 🤖 AI Agent MAIRA

### Mode Direct (Tanpa n8n)

Alur pesan dari pengguna:

```
Pengguna → AIAgentChat (React)
         → POST /api/ai-agent/message
         → Fast-Path Interceptor
              ├── Pola CMP-xxx    → query complaints (Supabase)
              ├── Pola SPMB-xxx   → query users + personal_data + school_data
              ├── Keyword jumlah  → COUNT(*) users
              └── Pesan umum      → callAIProvider (Groq/OpenAI/Gemini/OpenRouter)
                                      dengan system prompt dari knowledge_base
         → Respons JSON → Tampil di chat
```

### Mode n8n

Pesan diteruskan via HTTP POST ke URL webhook n8n yang dikonfigurasi di Admin. Backend mengirim payload `chatInput`, `sessionId`, `action: 'sendMessage'` ke n8n.

### Konfigurasi AI dari Admin

Masuk ke **Dashboard Admin → Tab Pengaturan Chatbot**:
- Pilih Mode: `direct` atau `n8n`
- Pilih Provider: `groq` / `openai` / `gemini` / `openrouter`
- Masukkan Model & API Key (disimpan terenkripsi di DB)
- Jika n8n: masukkan URL Webhook n8n

---

## 🐛 Troubleshooting

### Supabase Connection Error
```
Error: Invalid API key / relation does not exist
```
**Solusi:**
- Periksa `SUPABASE_URL` dan `SUPABASE_KEY` di `backend/.env`
- Gunakan **service role key** (bukan anon key) untuk backend
- Pastikan tabel sudah dibuat (jalankan `database.sql`)

### CORS Error
```
Access to XMLHttpRequest has been blocked by CORS policy
```
**Solusi:**
- Pastikan `FRONTEND_URL=http://localhost:5173` di `backend/.env`
- Restart backend setelah ubah `.env`

### File Upload Error
```
File type not allowed / File too large
```
**Solusi:**
- Format yang diizinkan: JPG, PNG, PDF
- Maksimal ukuran: 5 MB per file
- Pastikan folder `backend/uploads/` dapat ditulis

### AI Agent Tidak Merespons
```
AI API Error / Provider error
```
**Solusi:**
- Periksa API key di Dashboard Admin → Pengaturan Chatbot
- Pastikan kuota provider AI masih ada
- Coba tombol **"Test Koneksi"** di halaman pengaturan

### Mode Badge Berubah (n8n → Direct)
**Solusi:** Ini sudah diperbaiki — backend mengembalikan field `chatbot_mode` terpisah, frontend hanya update badge dari nilai ini, bukan dari mode per pesan.

### n8n Error: "Expected chatInput"
**Solusi:** Payload backend sudah menyertakan field `chatInput`. Pastikan node trigger n8n bertipe **"When chat message received"**, bukan HTTP Request biasa.

---

## 📝 Roadmap

- [ ] Payment Gateway Integration
- [ ] Email Notification otomatis (konfirmasi, hasil seleksi)
- [ ] SMS/WhatsApp Notification via gateway
- [ ] Cetak Bukti Pendaftaran (PDF)
- [ ] Ujian Seleksi Online Terintegrasi
- [ ] Mobile App (React Native)

---

## 📄 Lisensi

Proyek privat — MA Bina Cendekia Cirebon

---

## 👥 Kontak & Support

| Channel | Info |
|---------|------|
| 📧 Email | operatormabinacendekia@gmail.com |
| 📱 WhatsApp Admin | Pak Ismail: 0856-2484-8339 |
| 📱 WhatsApp Admin | Pak Habibi: 0857-5974-0408 |
| 💬 Chat AI | Gunakan widget MAIRA di halaman utama |

---

**Dibuat dengan ❤️ untuk MA Bina Cendekia Cirebon | v2.0.0**
