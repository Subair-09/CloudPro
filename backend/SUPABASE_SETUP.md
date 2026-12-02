# CloudPro — Supabase Managed PostgreSQL Integration Guide

This guide explains how to connect the CloudPro FastAPI backend to a **Supabase Managed PostgreSQL** database, run Alembic schema migrations, start the backend, and verify everything end-to-end.

---

## 1. Create a Supabase Project

1. Sign in to [https://supabase.com](https://supabase.com) and click **New Project**.
2. Choose your organization, enter a project name (e.g., `cloudpro-platform`), set a strong **Database Password** (store it safely in a password manager), and select the closest AWS region.
3. Wait 1–2 minutes for Supabase to provision the PostgreSQL instance.

---

## 2. Obtain PostgreSQL Connection Details

1. In your Supabase project dashboard, click **Connect** (top toolbar) or navigate to **Project Settings → Database**.
2. Under **Connection String**, choose **URI** and select one of the following modes:
   - **Session Pooler (Recommended for persistent FastAPI servers & Alembic migrations)** — port `5432`, IPv4-compatible:
     ```text
     postgresql+psycopg://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
     ```
   - **Transaction Pooler (For serverless / high-concurrency environments)** — port `6543`:
     ```text
     postgresql+psycopg://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
     ```
   - **Direct Connection** — port `5432` on `db.<project-ref>.supabase.co` (requires IPv6 or IPv4 add-on).

> **Important:** Prefix the SQLAlchemy URL with `postgresql+psycopg://` (psycopg3 driver) and keep `?sslmode=require` so TLS encryption is enforced. Never commit real credentials or Supabase `service_role` keys.

---

## 3. Configure Backend Environment Variables

1. Copy the template file:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Edit `backend/.env` and provide your real values:
   - `DATABASE_URL`: Your Supabase URI with `postgresql+psycopg://` and `?sslmode=require`.
   - `JWT_SECRET_KEY`: Random string at least 32 characters long (e.g., `python -c "import secrets; print(secrets.token_hex(32))"`).
   - `JWT_REFRESH_SECRET_KEY`: Separate random string at least 32 characters long.
   - `ACCESS_TOKEN_EXPIRE_MINUTES`: e.g., `30`
   - `REFRESH_TOKEN_EXPIRE_DAYS`: e.g., `7`
   - `FRONTEND_URL`: `http://localhost:5173`
   - `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` & `SEED_DEV_EMAIL` / `SEED_DEV_PASSWORD`: Optional initial login accounts seeded on first startup if `users` is empty.

3. Ensure `backend/.env` is never committed (`.gitignore` already ignores `.env` and `backend/.env`).

---

## 4. Run Alembic Database Migrations

Activate your virtual environment and run Alembic from inside `backend/`:

```bash
cd backend
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

alembic upgrade head
```

This safely creates all tables (`users`, `infrastructure_requests`, `infrastructure_resources`, `deployment_logs`, `audit_logs`, `resource_policies`, `allowed_instance_types`, `refresh_tokens`) with primary keys, foreign keys, constraints, and indexes without dropping existing data.

To inspect current migration status:
```bash
alembic current
```

---

## 5. Start the FastAPI Server

From inside `backend/`:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive Swagger API documentation is available at:
- `http://localhost:8000/docs`

Start the React frontend from the repository root:
```bash
npm run dev
```

---

## 6. Verify the Database Connection

1. Query the health-check endpoint:
   ```bash
   curl http://localhost:8000/api/health
   ```
   Expected `200 OK` response:
   ```json
   {
     "status": "healthy",
     "database": "connected"
   }
   ```
   If the database is unreachable, `/api/health` returns `503 Service Unavailable` with `{"status": "degraded", "database": "disconnected"}` without exposing connection strings or credentials.

2. Alternatively, check **Workspace Settings** inside the CloudPro UI, which displays live API and PostgreSQL connection status.

---

## 7. Troubleshooting Common Connection Errors

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `password authentication failed for user` | Incorrect DB password or unescaped special characters (`@`, `#`, `%`) in URI | URL-encode special characters in the password (`urllib.parse.quote_plus`) or reset DB password in Supabase Settings → Database |
| `could not translate host name` / `Network is unreachable` | Direct host `db.<ref>.supabase.co` resolves to IPv6 on an IPv4-only network | Use the **Session Pooler** URI (`aws-0-<region>.pooler.supabase.com:5432`) from Supabase **Connect** |
| `SSL connection is required` | Missing TLS mode | Append `?sslmode=require` to `DATABASE_URL` and keep `DB_SSL_MODE=require` |
| `DuplicatePreparedStatement` on port `6543` | PgBouncer transaction mode conflicts with prepared statements | CloudPro automatically disables psycopg prepared statements (`prepare_threshold=None`) and switches to `NullPool` when `:6543/` or `DB_USE_NULL_POOL=true` is detected |
| `503 Database service temporarily unavailable` | Database paused (Supabase free tier inactivity) or firewall block | Resume project in Supabase dashboard and verify `GET /api/health` |
