# Project Management System - AI Source of Truth and Documentation

This document serves as the comprehensive source of truth for the Project Management System. It is explicitly designed to be read by AI assistants and developers to understand the project structure, stack, database, and operational instructions before making any code changes.

## 1. Project Context and Tech Stack

A full-stack project management application focusing on user, bank, project, and task management.

- **Frontend**: React (Vite), Tailwind CSS, React Router, Wouter (or similar routing), React Query, Lucide Icons.
- **Backend**: Express.js, TypeScript.
- **Database**: PostgreSQL.
- **ORM**: Drizzle ORM.
- **Authentication**: JWT-based (Supports Local and LDAP strategies).

## 2. Directory Structure

```
ProjectManagement/
├── client/          # React frontend (Vite)
│   ├── src/         # React source code, components, pages
│   └── src/main.tsx # Frontend entry point
├── server/          # Express.js backend
│   ├── index.ts     # Backend entry point
│   ├── routes.ts    # API routes definitions
│   └── *_service.ts # Feature-specific services (e.g., email-service)
├── shared/          # Shared types and database schemas
│   └── schema.ts    # Drizzle ORM schema containing all DB definitions
├── docs/            # Project documentation and guides
├── uploads/         # File uploads directory
└── migrations/      # Database migrations (generated automatically)
```

## 3. Database Schema Overview (Drizzle ORM)

The project leverages Drizzle ORM (`shared/schema.ts`) to manage PostgreSQL. All changes to the database structure **must** be done through the `shared/schema.ts` file, followed by running `npm run db:push`. Manually running SQL is discouraged.

### Core Tables:
- `users`: User accounts and authentication details.
- `banks`: Bank entities that projects can be associated with.
- `projects`: High-level projects, which can be categorized (e.g., PAF or SUPPORT types).
- `tasks`: Individual task items linked to projects and assigned to users.
- `task_comments`: Interactive conversation threads on tasks.
- `project_attachments`: Records of uploaded files associated with projects.
- `audit_logs`: Application-wide audit trail for capturing data mutations.

## 4. Key Features & Business Logic

When adding or modifying features, AI should ensure these requirements are respected:
- **Authentication**: Features both LOCAL and LDAP fallback, mediated via `AUTH_MODE=LOCAL/LDAP`. JWTs handle session validation.
- **Audit Logging**: Important entities (tasks, projects, banks) must strictly record edits into `audit_logs`.
- **Email Notifications**: There's an `email-service.ts` to manage task assignment and update notifications. Changes to task watches or assignments should integrate with this.
- **File Uploads**: Managed locally in `uploads/` (customizable via `UPLOAD_DIR`). Files renamed uniquely on backend (`{timestamp}-{random}-{originalname}`) and metadata is tracked in `project_attachments`. Max size limited by `MAX_FILE_SIZE`.
- **Permissions Framework**: Role-based real-time permissions determining disabled actions on UI. Ensure new features check permissions without breaking UX (disable vs hide).

## 5. Development Infrastructure

### Available Scripts
- `npm run dev`: Starts the Vite dev server for frontend and the Express backend simultaneously on the proxy port (commonly `http://localhost:5000`).
- `npm run build`: Bundles the application for production deployment.
- `npm run start`: Starts the production server.
- `npm run check`: Performs TypeScript type checking.
- `npm run db:push`: Propagates Drizzle schema changes directly to PostgreSQL.

### Environment Configuration (.env)
A typical `.env` required to build and run the system:
```env
DATABASE_URL=postgresql://username:password@localhost:5432/projectmanagement
JWT_SECRET=your_super_secret_jwt_key
PORT=5000
NODE_ENV=development
UPLOAD_DIR=uploads
MAX_FILE_SIZE=10485760
AUTH_MODE=LOCAL
# LDAP_URL, LDAP_BASE_DN, LDAP_BIND_DN, LDAP_BIND_PASSWORD
```

## 6. AI Contribution Guidelines

When tasked with making changes to this codebase, the AI must:
1. **Analyze Schema First**: If modifying models, check `shared/schema.ts` and ensure Drizzle DB pushes are mentioned.
2. **Review Existing Services**: For emails, authentication, or task logic, integrate with exiting `server/` layer controllers (e.g. `email-service.ts`, `routes.ts`) instead of writing new parallel systems.
3. **Audit Trail Compliance**: When adding CRUD endpoints, make sure sensitive domain changes are properly logged into the audit trailing logic where appropriate.
4. **Environment Nuances**: Assume a Windows/Local setup by default unless IIS or Docker deployment configs are explicitly discussed.
5. **No Blind Port Overrides**: Be aware that the dev proxy defaults to `PORT` (usually 5000).

## 7. Setup & Execution (For New Users)
1. Install Node.js v18+ and PostgreSQL (or use Docker).
2. Configure `.env` as defined.
3. Establish the empty Postgres database (e.g., `CREATE DATABASE projectmanagement;`).
4. Run `npm install` and `npm run db:push`.
5. Run `npm run dev`. Navigate to `http://localhost:5000`.

*Note: For detailed local setup walkthroughs, refer to `docs/Local-Setup-Guide.md`.*
