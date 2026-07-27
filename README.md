# 💰 Finora – AI-Powered Personal Finance SaaS Platform

Finora is a full-stack **PERN-based (PostgreSQL, Express.js, React, Node.js)** Personal Finance SaaS Platform that helps users manage their finances effortlessly. Built with raw SQL (`node-postgres`) to demonstrate ACID transaction management and schema normalization, it enables secure expense tracking, AI-powered receipt scanning, insightful analytics, recurring transactions, automated email reports, and CSV import/export—all through an intuitive and responsive interface.

🚀 **Live Demo:** [[https://finora-shrav.vercel.app/](https://finora-shrav.vercel.app/)]

📂 **Repository:** [[https://github.com/ShravaniLad15/Finora-Finance-Management](https://github.com/ShravaniLad15/Finora-Finance-Management)]

---

## ✨ Features

### 🔐 Authentication & Security

* **JWT & Passport-based Authentication:** Secure user sessions and safe route routing.
* **Secure Password Hashing:** Powered by `bcrypt` for user data protection.
* **Protected Routes & User Isolation:** Users can only view, modify, or delete their own data enforced via parameterized queries.

### 💵 Transaction Management

* **Income & Expense Tracking:** Effortlessly add, edit, view, and delete transactions backed by exact `NUMERIC(12,2)` precision.
* **Bulk Operations & ACID Safety:** Clean up logs quickly with bulk delete capabilities wrapped inside database transaction blocks (`BEGIN`, `COMMIT`, `ROLLBACK`).
* **Search, Filter & Pagination:** High-performance lookup using advanced server-side data manipulation and composite B-tree SQL indexes.
* **CSV Data Engine:** Fully integrated CSV importer with custom column mapping tools.

### 🔄 Recurring Transactions & Automation

* **Smart Automation:** Schedule recurring income/expense records dynamically.
* **Automated Execution:** Powered by background `Node-Cron` jobs executing raw SQL queries to log scheduled entries.

### 📊 Analytics & Reporting Dashboard

* **Interactive Summaries:** Financial summary cards highlighting cash flow distributions computed directly via SQL aggregations (`SUM`, `COUNT`, `DATE_TRUNC`).
* **Data Visualization:** High-fidelity graphs mapping monthly trends and category-wise breakdowns via `Recharts`.
* **Scheduled Email Reports:** Configure custom reporting preferences to receive automated financial breakdowns via email.

### 🤖 AI Receipt Scanner

* **OCR Extractors:** Upload receipt images directly from your local drive.
* **Gemini AI Engine:** Extracted parameters auto-populate form elements, cutting down manual data entry overhead.

### 🎨 Customization & Accessibility

* **Theme Management:** Fully baked native support for both Light Mode and Dark Mode layouts.

---

## 🛠 Tech Stack

### Frontend

* **Core:** React (v19), TypeScript, Vite
* **Styling:** Tailwind CSS, Shadcn UI
* **State Management:** Redux Toolkit (with Redux Persist)
* **Routing & Client:** React Router DOM, Axios
* **Charts:** Recharts

### Backend

* **Runtime & Framework:** Node.js, Express.js
* **Database:** PostgreSQL (Raw SQL with `pg` / `node-postgres`)
* **Auth & Security:** JWT, Passport.js, Bcrypt
* **File Uploads:** Multer, Cloudinary
* **Automation:** Node-Cron
* **Mailing:** Resend API

### AI Integration

* **Model:** Google Gemini API (`@google/generative-ai`)

---

## 🏗 System Architecture

```
                User
                  │
                  ▼
           React + TypeScript
                  │
          REST API Requests
                  │
                  ▼
          Express.js + Node.js
          │      │      │      │
          │      │      │      │
          ▼      ▼      ▼      ▼
      PostgreSQL Cloudinary Gemini AI Resend
      (Raw SQL)   Images   Receipt  Emails

```

---

## 📁 Project Structure

```
Finora/
│
├── client/                 # Frontend React Application
│   ├── src/
│   │   ├── components/     # UI & Feature Components (Shadcn UI)
│   │   ├── features/       # Redux API Slices & Slices
│   │   ├── hooks/          # Custom Context Hooks
│   │   ├── pages/          # Layout & Page Views (Dashboard, Reports, Settings)
│   │   └── routes/         # Protected & Public Switch Routing
│   └── package.json
│
├── backend/                # Backend Express API
│   ├── src/
│   │   ├── config/         # Database pool & third-party service initializers
│   │   ├── controllers/    # API Request Handlers
│   │   ├── crons/          # Background Automations & Scheduler Jobs
│   │   ├── db/             # SQL Migration Scripts (schema.sql)
│   │   ├── mailers/        # Transactional Email Layout Templates
│   │   ├── routes/         # Express endpoint definitions
│   │   └── services/       # Core Business Logic & Raw SQL Queries
│   └── package.json
│
└── README.md

```

---

## ⚙️ Installation & Setup

### 1. Clone the repository

```bash
git clone https://github.com/your-username/finora.git
cd finora

```

### 2. Database Initialization

Ensure PostgreSQL is running locally or obtain a cloud PostgreSQL connection string. Initialize the database schema:

```bash
psql -U your_postgres_user -d your_postgres_database -f backend/src/db/schema.sql

```

### 3. Backend Setup

```bash
cd backend
npm install

```

Create a `.env` configuration template inside `/backend`:

```env
PORT=8000
DATABASE_URL=postgres://your_postgres_user:your_postgres_password@localhost:5432/your_postgres_database
PGHOST=localhost
PGPORT=5432
PGUSER=your_postgres_user
PGPASSWORD=your_postgres_password
PGDATABASE=your_postgres_database

JWT_SECRET=your_jwt_signing_key
JWT_EXPIRES_IN=7d

CLOUDINARY_CLOUD_NAME=your_cloudinary_name
CLOUDINARY_API_KEY=your_cloudinary_key
CLOUDINARY_API_SECRET=your_cloudinary_secret

GEMINI_API_KEY=your_google_gemini_token
RESEND_API_KEY=your_resend_mailing_token

FRONTEND_ORIGIN=http://localhost:5173

```

Start the development server:

```bash
npm run dev

```

### 4. Frontend Setup

```bash
cd ../client
npm install

```

Create a `.env` configuration template inside `/client`:

```env
VITE_API_URL=http://localhost:8000/api

```

Run the client application:

```bash
npm run dev

```

---

## 👩‍💻 Author

**Shravani Lad**

* LinkedIn: [[https://www.linkedin.com/in/shravani-lad-5b4a5822a/](https://www.linkedin.com/in/shravani-lad-5b4a5822a/)]
* GitHub: [[https://github.com/ShravaniLad15](https://github.com/ShravaniLad15)]

⭐ *If you found this project helpful, consider giving it a star!*
