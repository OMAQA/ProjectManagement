# Project Management Application

## Overview

This is a full-stack project management and task tracking application designed to replace Excel-based workflows. The system manages banks, projects, tasks, and audit logs with a modern React frontend and Express.js backend. It features JWT-based authentication, comprehensive CRUD operations, and real-time dashboard analytics.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript, built using Vite
- **Routing**: Wouter for client-side navigation
- **State Management**: TanStack React Query for server state and caching
- **UI Components**: shadcn/ui component library with Radix UI primitives
- **Styling**: Tailwind CSS with CSS variables for theming (light/dark mode support)
- **Forms**: React Hook Form with Zod validation
- **Charts**: Recharts for dashboard analytics

The frontend follows a component-based architecture with:
- `client/src/pages/` - Page components (Dashboard, Banks, Projects, Tasks, Audit, Settings)
- `client/src/components/` - Reusable UI components including layout shell with collapsible sidebar
- `client/src/hooks/` - Custom React hooks for data fetching (use-auth, use-banks, use-projects, use-tasks, etc.)
- `client/src/lib/` - Utility functions and query client configuration

### Backend Architecture
- **Runtime**: Node.js with Express.js
- **Language**: TypeScript with ESM modules
- **API Style**: RESTful JSON API
- **Authentication**: JWT-based with token stored in localStorage
- **Password Hashing**: scrypt with random salt

The backend follows a modular structure:
- `server/index.ts` - Express app setup and middleware
- `server/routes.ts` - API route handlers with authentication middleware
- `server/storage.ts` - Data access layer interface
- `server/db.ts` - Database connection using Drizzle ORM

### Data Layer
- **ORM**: Drizzle ORM with PostgreSQL dialect
- **Schema**: Defined in `shared/schema.ts` using Drizzle's schema builder
- **Validation**: Zod schemas generated from Drizzle schemas via drizzle-zod
- **Migrations**: Managed via `drizzle-kit push`

### Shared Code
The `shared/` directory contains code used by both frontend and backend:
- `shared/schema.ts` - Database schema definitions and TypeScript types
- `shared/routes.ts` - API contract definitions with Zod schemas for request/response validation

### Key Design Patterns
- **Type-Safe API Contract**: Routes defined with Zod schemas ensure type safety across frontend and backend
- **Authentication Middleware**: JWT verification middleware protects API routes
- **Audit Logging**: All entity changes are logged with old/new values for compliance tracking
- **Pagination**: List endpoints support pagination with page/limit parameters

### Data Model
- **Users**: Authentication, settings (theme, colors), activity tracking
- **Banks**: Top-level organizational units
- **Projects**: Belong to banks, can be PAF or SUPPORT type
- **Tasks**: Belong to projects, have status, priority, assignments, dates
- **Task Comments**: Associated with tasks for collaboration
- **Audit Logs**: Track all entity changes with timestamps

## External Dependencies

### Database
- **PostgreSQL**: Primary database accessed via `DATABASE_URL` environment variable
- **Drizzle ORM**: Type-safe database queries and schema management
- **connect-pg-simple**: PostgreSQL session store (available but JWT is primary auth)

### Authentication
- **jsonwebtoken**: JWT token generation and verification
- **JWT_SECRET**: Environment variable for signing tokens (defaults to development value)

### Third-Party UI Libraries
- **Radix UI**: Accessible UI primitives (dialogs, dropdowns, tooltips, etc.)
- **Recharts**: Data visualization for dashboard charts
- **date-fns**: Date formatting and manipulation
- **xlsx**: Excel file import/export functionality
- **framer-motion**: Animations (referenced in requirements)

### Development Tools
- **Vite**: Frontend build tool with HMR
- **esbuild**: Backend bundling for production
- **TypeScript**: Type checking across the entire codebase
- **Tailwind CSS**: Utility-first CSS framework

### Replit-Specific
- **@replit/vite-plugin-runtime-error-modal**: Error overlay in development
- **@replit/vite-plugin-cartographer**: Development tooling
- **@replit/vite-plugin-dev-banner**: Development environment indicator