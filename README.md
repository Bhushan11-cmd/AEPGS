# Automated Exam Paper Generation System

**BCS (Bachelor of Computer Science) Final-Year Academic Project**

A secure, multi-department, role-based MERN Stack platform where academic departments manage teachers, subjects, versioned syllabi, standardized question-bank templates, and approved questions contributed by multiple teachers—and automatically generate **at least three distinct examination paper sets (Set A, Set B, Set C)** with strict marks/coverage validation and A4 PDF export.

---

## 1. Technology Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router DOM, Axios, Lucide React, React Context API
- **Backend:** Node.js, Express.js, MongoDB, Mongoose
- **Authentication & Security:** JWT (`jsonwebtoken`), `bcryptjs`, Role-Based Access Control (`admin`, `department`, `teacher`), `helmet`, `express-rate-limit`, `express-validator`
- **AI & PDF Extraction:** Google Gemini API (`gemini-3.5-flash-lite` primary with failover & exponential backoff), `pdf-parse` (page-by-page extraction with built-in NEP 2.0 structured parser fallback), async background batch processing
- **File Processing & PDF:** `multer`, `exceljs` (dropdown validations, Instructions & Syllabus Reference sheets), `csv-parse`, `mammoth` (DOCX), `pdfkit` (A4 PDFs)
- **Notifications & Auditing:** `nodemailer`, in-app `Notification`, `EmailLog`, `AuditLog`

---

## Key Features Added

- **AI Automatic Subject Creation from Syllabus PDF:** Upload multi-page university syllabus PDFs (e.g., NEP 2.0), extract subjects in background page batches (12 pages/batch), detect FY/SY/TY, Semester I–VI, units, topics, credits, marks, and page references; review in a selective table with checkboxes, confidence scores, optional subject codes (or system-generated internal codes), duplicate handling (`Skip` / `Update` / `Review`), and partial draft persistence.
- **AI-Based Syllabus Weightage & Examination Marks Management:** Dedicated tab inside Syllabus Manager keeping **Syllabus Weightage (%)** and **Examination Marks** strictly separate (no teaching hours), with source badges (`Official PDF` / `AI Recommended` / `Manual`), flexible exam totals, live SVG donut/bar charts, Draft → Approve → Publish workflow, and history tracking.
- **Direct Syllabus Integration in Question Bank Templates:** Auto-loads subject syllabus on selection, lets Department include the entire syllabus or select specific units/topics, generates styled Excel templates with dropdowns (`Question Type`, `Language`, `Difficulty`, `Bloom Level`, `Marks`, `Unit`, `Topic`), separate `Instructions` and `Syllabus Reference` sheets, version-drift warnings, duplicate/toggle/version history, and unit/topic import validation.
- **AI Automatic Paper Pattern Detection:** `AI Detect Paper Pattern` button inside the existing Create Paper Pattern modal extracts official examination schemes (e.g., NEP 2.0 SEE `Q1`–`Q4` compulsory/optional rules) strictly from the selected subject's PDF pages into Draft for review.
- **Weightage-Based Automatic Paper Generation:** Unit-wise and optional topic-wise weightage (`%` or marks, summing to 100%) with pre-generation availability validation (missing question/mark counts), multi-set (Set A/B/C) generation without duplicates, and target-vs-actual Generation Summary.
- **Safe Bulk & Delete Management:** Multi-select bulk delete for Subjects (protecting subjects linked to questions/patterns/papers) and Teacher Question Bank (protecting approved/other-teacher/in-use questions), plus safe delete/clear options for Syllabus versions and drafts.

---

## 2. System Architecture

```mermaid
flowchart LR
  Client["React + Vite + Tailwind UI"] -->|HTTPS / REST JSON + JWT| API["Express.js API Gateway"]
  API --> AuthMW["JWT & Role/Dept Isolation Middleware"]
  AuthMW --> Controllers["Domain Controllers"]
  Controllers --> Sim["3-Layer Similarity Service"]
  Controllers --> Parser["Excel / CSV / DOCX Parser"]
  Controllers --> Gen["Paper Generator & Validator"]
  Controllers --> PDF["PDFKit A4 Generator"]
  Controllers --> Mail["Nodemailer & Notification Service"]
  Controllers --> DB[("MongoDB (16+ Collections)")]
  PDF --> Storage["server/uploads/papers/"]
```

---

## 3. Data Flow Diagrams

### DFD Level 0 (Context Diagram)

```mermaid
flowchart LR
  Admin((Admin)) -->|Manage Departments & Settings| Sys["Automated Exam Paper Generation System"]
  Dept((Department)) -->|Subjects, Syllabus, Templates, Approvals| Sys
  Teacher((Teacher)) -->|Upload Questions, Generate Papers| Sys
  Sys -->|Audit Logs & Stats| Admin
  Sys -->|Pending Reviews & Paper Batches| Dept
  Sys -->|Templates, Notifications, A4 PDFs| Teacher
```

### DFD Level 1 (Core Paper Generation Flow)

```mermaid
flowchart TD
  T[Teacher] -->|1. Download Template| TPL[(Templates)]
  T -->|2. Upload .xlsx/.csv/.docx| P[Parser & Validator]
  P -->|3. Similarity Check| SIM[3-Layer Similarity Engine]
  SIM -->|4. Store as Pending| QB[(Question Bank)]
  D[Department] -->|5. Review & Approve| QB
  D -->|6. Configure Syllabus & Pattern| PAT[(Paper Patterns)]
  T -->|7. Trigger Generation| GEN[Paper Generator]
  QB -->|Approved Questions| GEN
  PAT -->|Constraints| GEN
  GEN -->|8. Validate 9 Rules| VAL[Paper Validator]
  VAL -->|9. Render A4 PDFs| PDF[PDFKit Storage]
  PDF -->|10. Submit & Approve| D
```

---

## 4. Entity-Relationship (ER) Overview

- **Department** `1 --- N` **User** (Department Coordinators & Teachers)
- **Department** `1 --- N` **Subject**
- **User (Teacher)** `M --- N` **Subject** via **TeacherSubjectAssignment**
- **Subject** `1 --- N` **Syllabus** (Versioned Units → Topics → Learning Outcomes)
- **Subject** `1 --- N` **PaperPattern** (Sections, Marks, Difficulty/Unit rules)
- **Subject** `1 --- N` **Question** (with `uploadBatchId`, `approvalStatus`, `similarityStatus`)
- **PaperBatch** `1 --- N` **PaperSet** (Set A, Set B, Set C)

---

## 5. Installation & Setup

### Prerequisites
- Node.js v18+ (tested on v26.7.0)
- MongoDB Community Server running on `mongodb://127.0.0.1:27017`

### 1. Backend Setup
```bash
cd Automated-Exam-Paper-Generation/server
npm install
# Configure .env (MONGO_URI, JWT_SECRET, EMAIL_PROVIDER=brevo for Render Free, GEMINI_* optional for AI extraction)
# Production frontend URL for all email links (login, reset, activation, notifications):
# FRONTEND_URL=https://aepgs.vercel.app
# Free HTTPS Email API (Brevo - 300 emails/day free forever, port 443):
# EMAIL_PROVIDER=brevo
# BREVO_API_KEY=xkeysib-<your_brevo_v3_key>
# EMAIL_FROM=<your_verified_sender_email>
# EMAIL_FROM_NAME="Examportal"
# EMAIL_REPLY_TO=<your_gmail_or_reply_address>
# GEMINI_API_KEY=<your_key>
# GEMINI_MODEL=gemini-3.5-flash-lite
# GEMINI_TIMEOUT_MS=120000
# GEMINI_BATCH_PAGES=12
node utils/seedAdmin.js
npm run dev
```
Default seeded Admin credentials (from `.env`):
- **Email:** `admin@examgen.edu`
- **Password:** `Admin@123456`

### 2. Demo Dataset Seeding (Optional)
To populate the database with the **Computer Science (CS)** demo department, 5 subjects, 4 approved teachers, 1 pending teacher, DBMS syllabus, question-bank template, 39 DBMS questions (initially `Pending`), and the 60-mark DBMS paper pattern:

```bash
cd Automated-Exam-Paper-Generation/server
npm run seed:demo
```
The script is **idempotent** — running it multiple times will not create duplicate records.

#### Current Fresh Accounts (After Reset)

| Role | Email | Password | Notes |
|---|---|---|---|
| **Admin** | `admin@examgen.edu` | `Admin@123456` | System-wide admin |
| **Department (CS)** | `cs.dept@examgen.edu` | `Demo@123456` | Computer Science coordinator |
| **Teacher 1** | `teacher1@examgen.edu` | `Demo@123456` | Prof. Anita Sharma (`CS-FAC-01`) |
| **Teacher 2** | `teacher2@examgen.edu` | `Demo@123456` | Prof. Rahul Kulkarni (`CS-FAC-02`) |

*(To load the full sample DBMS dataset instead, run `npm run seed:demo` inside `server/`.)*

### 3. Frontend Setup
```bash
cd Automated-Exam-Paper-Generation/client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run End-to-End Automated Tests
```bash
cd Automated-Exam-Paper-Generation/server
npm test
```

---

## 6. Key API Endpoints

| Module | Endpoints |
|---|---|
| **Auth** | `POST /api/auth/login`, `POST /api/auth/register-teacher`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` |
| **Admin** | `GET /api/admin/dashboard`, `GET/POST /api/admin/departments`, `PATCH /api/admin/departments/:id/toggle-status`, `POST /api/admin/departments/:id/reset-access`, `GET/PUT /api/admin/settings`, `GET /api/admin/audit-logs` |
| **Department** | `GET /api/department/dashboard`, `GET/POST /api/department/teachers`, `GET /api/department/teacher-approvals`, `PATCH /api/department/teacher-approvals/:id`, `GET/POST /api/department/subjects`, `PUT/DELETE /api/department/subjects/:id`, `POST /api/department/subjects/bulk-delete`, `POST /api/department/assignments`, `DELETE /api/department/assignments/:id`, `GET /api/department/reports` |
| **Syllabi & AI Import** | `GET/POST /api/syllabi`, `PUT/DELETE /api/syllabi/:id`, `DELETE /api/syllabi/clear-drafts`, `GET /api/syllabi/compare`, `POST /api/syllabi/ai-import/extract`, `POST /api/syllabi/ai-import/drafts/:id/retry-failed`, `GET/PUT/DELETE /api/syllabi/ai-import/drafts/:id`, `POST /api/syllabi/ai-import/drafts/:id/confirm`, `GET /api/syllabi/distributions`, `GET/PUT /api/syllabi/:id/distribution`, `POST /api/syllabi/:id/distribution/ai-suggest`, `PATCH /api/syllabi/:id/distribution/approve`, `PATCH /api/syllabi/:id/distribution/publish` |
| **Templates & Questions** | `GET/POST /api/templates`, `PUT /api/templates/:id`, `POST /api/templates/:id/duplicate`, `PATCH /api/templates/:id/toggle-status`, `GET /api/templates/:id/versions`, `GET /api/templates/:id/download`, `POST /api/questions/upload-preview`, `POST /api/questions/upload-confirm/:uploadId`, `GET/POST /api/questions`, `DELETE /api/questions/:id`, `POST /api/questions/bulk-delete`, `PATCH /api/questions/:id/review` |
| **Patterns & Papers** | `GET/POST /api/patterns`, `POST /api/patterns/ai-detect`, `PATCH /api/patterns/:id/weightage`, `POST /api/papers/preview-availability`, `POST /api/papers/generate`, `POST /api/papers/:id/submit`, `PATCH /api/papers/:id/review`, `GET /api/papers/sets/:setId/pdf` |

---

## 7. User Manual (Acceptance Workflow)

1. **Admin** logs in at `/login` (Admin tab) and creates one or more Departments (e.g., Computer Science) along with Department Coordinator credentials.
2. **Department** logs in, creates **Subjects** (e.g., `CS301 - DBMS`), creates **Syllabus** versions, creates **Question Bank Templates**, and **Approves** or **Creates** individual Teacher accounts.
3. **Department** assigns multiple subjects to teachers (and multiple teachers to the same subject).
4. **Teachers** log in individually, download assigned Excel/CSV templates, fill questions, and upload via **Upload Question Bank** (supports `.xlsx`, `.csv`, `.docx`). The system previews invalid rows and flags duplicates/similar questions before importing as `Pending`.
5. **Department** reviews and approves questions into the shared subject question bank.
6. **Department** creates and approves a **Paper Pattern** (verifying exact total marks).
7. **Teacher** selects an assigned subject, syllabus version, and approved pattern to generate **Set A, Set B, and Set C** simultaneously, previews them, downloads Draft PDFs, and submits the batch.
8. **Department** reviews all 3 sets and approves the batch (or returns it for revision), generating final versioned A4 PDFs (without answers/rubrics) and recording notifications, email logs, and audit logs.
