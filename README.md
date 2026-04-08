# 🦷 Dental Clinic CRM — Backend

A production-ready, scalable REST API backend for managing dental clinics built with NestJS, PostgreSQL (Prisma ORM), Redis, and RabbitMQ.

---

## 📐 Architecture

```
src/
├── config/                  # App, DB, JWT, Redis, AWS, Winston configs
├── common/
│   ├── decorators/          # @CurrentUser, @Roles, @ApiPaginationQuery
│   ├── dto/                 # Shared DTOs (PaginationDto, paginate helper)
│   ├── filters/             # Global HTTP exception filter (handles Prisma errors)
│   └── interceptors/        # LoggingInterceptor, TransformInterceptor
├── prisma/                  # PrismaService (global module)
└── modules/
    ├── auth/                # JWT auth, refresh tokens, RBAC guards, strategies
    ├── users/               # Users + Clinics management
    ├── patients/            # Patient CRUD + medical history + debt summary
    ├── appointments/        # Booking with overlap-prevention algorithm
    ├── treatments/          # Procedure records per patient
    ├── billing/             # Payments (ACID) + Debt tracking + Service catalog
    ├── reports/             # Revenue, patient stats, doctor performance (Redis cached)
    ├── notifications/       # SMS/Email/Telegram via Bull queue
    ├── files/               # S3 file upload with local fallback
    └── audit/               # Immutable audit log for all critical actions
```

---

## 🚀 Quick Start

### 1. Clone & Install

```bash
git clone <repo-url>
cd dental-crm
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your secrets
```

### 3. Start Infrastructure (Docker)

```bash
# Full stack (production mode)
docker compose up -d

# Development mode (with Prisma Studio)
docker compose -f docker-compose.yml -f docker-compose.dev.yml --profile dev up
```

### 4. Run Migrations & Seed

```bash
npm run prisma:migrate       # Dev: creates migration files
npm run prisma:migrate:prod  # Prod: applies existing migrations
npm run prisma:seed          # Seed sample data + test accounts
```

### 5. Start the App

```bash
npm run start:dev   # Development (hot reload)
npm run start:prod  # Production
```

📖 **Swagger UI**: http://localhost:3000/docs

---

## 🔐 Authentication Flow

```
POST /api/v1/auth/login
  → { accessToken, refreshToken }

Use accessToken in header:
  Authorization: Bearer <accessToken>

Specify clinic in header:
  X-Clinic-ID: <clinicId>

Refresh when accessToken expires:
  POST /api/v1/auth/refresh
  Authorization: Bearer <refreshToken>
```

---

## 👥 Roles & Permissions

| Endpoint Group       | SUPER_ADMIN | DOCTOR | ASSISTANT | PATIENT |
|----------------------|:-----------:|:------:|:---------:|:-------:|
| Create Users/Clinics | ✅          | ➖     | ❌        | ❌      |
| Manage Patients      | ✅          | ✅     | ✅        | ❌      |
| Book Appointments    | ✅          | ✅     | ✅        | ❌      |
| Record Treatments    | ✅          | ✅     | ❌        | ❌      |
| Billing & Payments   | ✅          | ✅     | ✅        | ❌      |
| View Reports         | ✅          | ✅     | ❌        | ❌      |
| Audit Logs           | ✅          | ✅     | ❌        | ❌      |
| Upload Files         | ✅          | ✅     | ✅        | ❌      |

---

## 📋 API Endpoints

### Auth
| Method | Path                     | Description                          |
|--------|--------------------------|--------------------------------------|
| POST   | `/auth/register`         | Register new user                    |
| POST   | `/auth/login`            | Login, get JWT tokens                |
| POST   | `/auth/refresh`          | Refresh access token                 |
| POST   | `/auth/logout`           | Invalidate refresh token             |
| GET    | `/auth/me`               | Get current user profile             |
| PATCH  | `/auth/change-password`  | Change password                      |

### Patients
| Method | Path                    | Description                          |
|--------|-------------------------|--------------------------------------|
| POST   | `/patients`             | Create patient                       |
| GET    | `/patients`             | List with pagination & search        |
| GET    | `/patients/:id`         | Patient profile + full history       |
| PATCH  | `/patients/:id`         | Update patient info                  |
| DELETE | `/patients/:id`         | Soft delete                          |
| GET    | `/patients/:id/debts`   | Outstanding debts summary            |

### Appointments
| Method | Path                           | Description                    |
|--------|--------------------------------|--------------------------------|
| POST   | `/appointments`                | Book (overlap-safe)            |
| GET    | `/appointments`                | List with filters              |
| GET    | `/appointments/schedule/:docId`| Doctor schedule for a date     |
| GET    | `/appointments/:id`            | Appointment details            |
| PATCH  | `/appointments/:id`            | Reschedule / change status     |
| DELETE | `/appointments/:id`            | Cancel + soft delete           |

### Treatments
| Method | Path                              | Description              |
|--------|-----------------------------------|--------------------------|
| POST   | `/treatments`                     | Record procedure         |
| GET    | `/treatments/patient/:patientId`  | Patient treatment history|
| GET    | `/treatments/:id`                 | Single record            |
| PATCH  | `/treatments/:id`                 | Update record            |

### Billing
| Method | Path             | Description                        |
|--------|------------------|------------------------------------|
| POST   | `/payments`      | Record payment (ACID transaction)  |
| GET    | `/payments`      | List with filters                  |
| POST   | `/debts`         | Create debt record                 |
| GET    | `/debts`         | List unpaid debts + total          |
| POST   | `/services`      | Create service/procedure           |
| GET    | `/services`      | List services with pricing         |
| PATCH  | `/services/:id`  | Update service                     |
| DELETE | `/services/:id`  | Soft delete service                |

### Reports (Redis cached, 5 min TTL)
| Method | Path                   | Description                    |
|--------|------------------------|--------------------------------|
| GET    | `/reports/revenue`     | Revenue by period              |
| GET    | `/reports/patients`    | Patient statistics             |
| GET    | `/reports/doctors`     | Doctor performance             |

### Files
| Method | Path                         | Description                    |
|--------|------------------------------|--------------------------------|
| POST   | `/files/upload/:patientId`   | Upload file (S3 or local)      |
| GET    | `/files/:id/download`        | Get pre-signed download URL    |
| GET    | `/files/patient/:patientId`  | List patient files             |
| DELETE | `/files/:id`                 | Delete file                    |

---

## 🗄️ Database Schema

Key design decisions:
- **Soft deletes** via `deletedAt` on all major entities
- **Multi-clinic** via `UserClinic` junction table
- **ACID payments** via Prisma `$transaction`
- **Indexed** for performance: clinic+time, doctor+time, patient phone/name
- **Decimal** for money fields (never float)

---

## ⚡ Performance Features

- **Redis caching** on report endpoints (5-min TTL, invalidated on writes)
- **Pagination** on all list endpoints (max 100 per page)
- **Database indexes** on foreign keys and common filters
- **N+1 prevention** via Prisma `include` with field selection
- **Slow query logging** (>500ms) in development mode

---

## 🔒 Security Features

- JWT access tokens (15min) + refresh tokens (7d), stored hashed
- Passwords hashed with bcrypt (12 rounds)
- Helmet.js HTTP security headers
- CORS with configurable allowed origins
- Rate limiting (100 req/min global, 5 req/min on register)
- Input validation via class-validator + whitelist
- Soft deletes preserve data integrity
- Audit logs for all critical mutations

---

## 📬 Notification Queue

All notifications processed asynchronously via Bull (Redis-backed):

```
Appointment created
  → Bull job queued with 24h delay
  → NotificationsProcessor handles:
      - SMS via Twilio
      - Email via SMTP (nodemailer)
      - Telegram via Bot API
  → 3 retry attempts with exponential backoff
  → Status recorded in notifications table
```

RabbitMQ Management UI: http://localhost:15672 (guest/guest)

---

## 🧪 Test Credentials (after seed)

```
SUPER_ADMIN  →  admin@dentalcrm.com       / Admin@123456
DOCTOR       →  doctor@brightsmile.uz    / Doctor@123
ASSISTANT    →  assistant@brightsmile.uz / Assistant@123
Clinic ID    →  00000000-0000-0000-0000-000000000001
```

---

## 🐳 Docker Services

| Service       | Port  | Purpose                      |
|---------------|-------|------------------------------|
| App           | 3000  | NestJS API                   |
| PostgreSQL    | 5432  | Primary database             |
| Redis         | 6379  | Cache + Bull queue store     |
| RabbitMQ      | 5672  | Message broker               |
| RabbitMQ UI   | 15672 | Management console           |
| Prisma Studio | 5555  | DB admin UI (dev profile)    |

---

## 🔧 Available Scripts

```bash
npm run start:dev           # Hot reload development
npm run build               # Compile TypeScript
npm run start:prod          # Production server
npm run prisma:generate     # Regenerate Prisma client
npm run prisma:migrate      # Create + apply migration
npm run prisma:migrate:prod # Apply migrations (CI/CD)
npm run prisma:studio       # Open Prisma Studio
npm run prisma:seed         # Seed database
npm run test                # Unit tests
npm run test:e2e            # End-to-end tests
npm run test:cov            # Coverage report
```

---

## ☁️ Cloud Deployment Checklist

- [ ] Set all env vars in secret manager (AWS Secrets Manager / GCP Secret Manager)
- [ ] Use managed PostgreSQL (RDS / Cloud SQL) with connection pooling (PgBouncer)
- [ ] Use ElastiCache / Redis Cloud for Redis
- [ ] Configure S3 bucket with proper IAM roles (no hardcoded credentials)
- [ ] Set `NODE_ENV=production` to disable Swagger
- [ ] Enable SSL termination at load balancer
- [ ] Set up log aggregation (CloudWatch / Datadog)
- [ ] Configure health check at `/api/v1/health` in load balancer
- [ ] Run `npm run prisma:migrate:prod` in CI/CD before deploying

---

## 📁 Project Structure

```
dental-crm/
├── src/
│   ├── app.module.ts           # Root module (imports all)
│   ├── main.ts                 # Bootstrap (Swagger, guards, pipes, CORS)
│   ├── health.controller.ts    # /health endpoint
│   ├── config/                 # Configuration namespaces
│   ├── common/                 # Shared utilities
│   └── modules/                # Feature modules (10 domains)
├── prisma/
│   ├── schema.prisma           # Full database schema
│   └── seed.ts                 # Database seeder
├── Dockerfile                  # Multi-stage production build
├── docker-compose.yml          # Full stack
├── docker-compose.dev.yml      # Dev overrides
├── .env.example                # All required env vars documented
└── README.md
```
