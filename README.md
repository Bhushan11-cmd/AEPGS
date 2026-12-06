# Automated Exam Paper Generation System

**BCS (Bachelor of Computer Science) Final-Year Academic Project**

A secure, multi-department, role-based MERN Stack platform where academic departments manage teachers, subjects, versioned syllabi, standardized question-bank templates, and approved questions contributed by multiple teachers—and automatically generate **at least three distinct examination paper sets (Set A, Set B, Set C)** with strict marks/coverage validation and A4 PDF export.

---

## 1. Technology Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router DOM, Axios, Lucide React, React Context API
- **Backend:** Node.js, Express.js, MongoDB, Mongoose
- **Authentication & Security:** JWT (`jsonwebtoken`), `bcryptjs`, Role-Based Access Control (`admin`, `department`, `teacher`), `helmet`, `express-rate-limit`, `express-validator`
- **File Processing & PDF:** `multer`, `exceljs`, `csv-parse`, `mammoth` (DOCX), `pdfkit` (A4 PDFs)
- **Notifications & Auditing:** `nodemailer`, in-app `Notification`, `EmailLog`, `AuditLog`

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
  Controllers --> DB[("MongoDB (24 Collections)")]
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

- **Admin (`User` role: `admin`)** `1 --- N` **Department** (Provisions, edits, enables/disables, and cascade-deletes departments)
- **Ternary Relationship (`Assigned_to`)**: **Department** (`1`) `---` **Teacher** (`M`) `---` **Subject** (`N`) via **TeacherSubjectAssignment**
- **Teacher** `1 --- N` **Question** (`Authors` questions across assigned subjects)
- **Subject** `1 --- N` **Syllabus** (Versioned Units → Topics → Learning Outcomes, with in-place edit, version comparison, and guarded delete)
- **Subject** `1 --- N` **PaperPattern** (Sections with Compulsory / Optional / Internal Choice rules & custom question types)
- **Subject** `1 --- N` **Question** (with `uploadBatchId`, `approvalStatus`, and Jaccard `similarityStatus`)
- **PaperPattern** `1 --- 3` **PaperSet** (Set A, Set B, Set C non-overlapping `Question` selections via `PaperBatch`)

---

## 5. Installation & Setup

### Prerequisites
- Node.js v18+ (verified on v26.13.1)
- MongoDB Community Server running on `mongodb://127.0.0.1:27017`

### 1. Backend Setup
```bash
cd server
npm install
# Configure .env from .env.example (MONGO_URI, JWT_SECRET, SMTP_* optional)
npm run seed
npm run dev
```
Default seeded Admin credentials (from `.env`):
- **Email:** `admin@examgen.edu`
- **Password:** `Admin@123456`

### 2. Demo Environment & Active Login Credentials
To initialize a sample **Computer Science (CS)** department, subjects, and sample records during development, run `npm run seed:demo` inside `server/`.

#### Active Login Credentials

| Role | Email | Password | Notes |
|---|---|---|---|
| **Admin** | `admin@examgen.edu` | `Admin@123456` | System-wide administrator |
| **Department (CS)** | `cs.dept@examgen.edu` | `Demo@123456` | Computer Science coordinator |
| **Teacher 1** | `teacher1@examgen.edu` | `Demo@123456` | Assigned: `DBMS`, `Java` |
| **Teacher 3** | `teacher3@examgen.edu` | `Demo@123456` | Assigned: `DBMS`, `Computer Networks` |
| **Pending Teacher** | `pending.teacher@examgen.edu` | `Demo@123456` | Blocked until CS Department approves |

> **Note:** `teacher2` and `teacher4` logins have been removed from active credentials and the question bank starts cleared (`0` questions). Teachers can upload `.xlsx`, `.csv`, or `.docx` question banks from **Upload Question Bank** for Department approval before generating Set A/B/C papers.

### 3. Frontend Setup
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 4. Run Automated Tests
```bash
cd server
npm test
node tests/testSecurity.js
node tests/testPatternCRUD.js
node tests/testSubjectPatterns.js
node tests/testEmailNotifications.js
```

---

## 6. Key API Endpoints

| Module | Endpoints |
|---|---|
| **Auth** | `POST /api/auth/login`, `POST /api/auth/register-teacher`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` |
| **Admin** | `GET /api/admin/dashboard`, `GET/POST /api/admin/departments`, `PUT/DELETE /api/admin/departments/:id`, `PATCH /api/admin/departments/:id/toggle-status`, `POST /api/admin/departments/:id/reset-access`, `GET/PUT /api/admin/settings`, `GET /api/admin/audit-logs`, `POST /api/admin/backup`, `POST /api/admin/restore` |
| **Department** | `GET /api/department/dashboard`, `GET/POST/PUT /api/department/teachers`, `GET /api/department/teacher-approvals`, `PATCH /api/department/teacher-approvals/:id`, `GET/POST /api/department/subjects`, `POST /api/department/assignments`, `DELETE /api/department/assignments/:id`, `GET /api/department/reports` |
| **Academic** | `GET/POST/PUT/DELETE /api/syllabi`, `POST /api/syllabi/bulk-delete`, `GET/POST /api/templates`, `GET /api/templates/:id/download`, `POST /api/questions/upload-preview`, `POST /api/questions/upload-confirm/:uploadId`, `GET/POST/PUT/DELETE /api/questions`, `POST /api/questions/bulk-delete`, `PATCH /api/questions/:id/review`, `POST /api/questions/bulk-review`, `GET/POST/PUT/DELETE /api/patterns`, `POST /api/papers/generate`, `POST /api/papers/:id/submit`, `PATCH /api/papers/:id/review`, `GET /api/papers/sets/:setId/pdf` |

---

## 7. User Manual (Acceptance Workflow)

1. **Admin** logs in at `/login` (Admin tab) and creates, edits, disables, or deletes Departments along with Department Coordinator credentials.
2. **Department** logs in, creates **Subjects** (e.g., `CS301 - DBMS`), creates **Syllabus** versions, creates **Question Bank Templates**, and **Approves** or **Creates** individual Teacher accounts.
3. **Department** assigns multiple subjects to teachers (and multiple teachers to the same subject).
4. **Teachers** log in individually, download assigned Excel/CSV templates, fill questions, and upload via **Upload Question Bank** (supports `.xlsx`, `.csv`, `.docx`). The system previews invalid rows and flags duplicates/similar questions before importing as `Pending`.
5. **Department** reviews and approves questions into the shared subject question bank.
6. **Department** creates and approves a **Paper Pattern** (verifying exact total marks).
7. **Teacher** selects an assigned subject, syllabus version, and approved pattern to generate **Set A, Set B, and Set C** simultaneously, previews them, downloads Draft PDFs, and submits the batch.
8. **Department** reviews all 3 sets and approves the batch (or returns it for revision), generating final versioned A4 PDFs (without answers/rubrics) and recording notifications, email logs, and audit logs.
