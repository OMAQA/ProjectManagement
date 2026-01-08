# Project Management System

A full-stack project management application built with React, Express.js, and PostgreSQL.

## Project Structure

```
ProjectManagement/
├── client/          # React frontend (Vite)
├── server/          # Express.js backend
├── shared/          # Shared types and schemas
├── uploads/         # File uploads directory
└── migrations/      # Database migrations (generated)
```

## Prerequisites

Before running this project locally, ensure you have the following installed:

### 1. **Node.js** (Required)
- **Version**: Node.js 18.x or higher
- **Check installation**: `node --version`
- **Download**: https://nodejs.org/

### 2. **PostgreSQL** (Required)
- **Version**: PostgreSQL 12 or higher
- **Check installation**: `psql --version`
- **Download**: https://www.postgresql.org/download/
- **Alternative**: Use Docker to run PostgreSQL (see Docker section below)

### 3. **npm** (Comes with Node.js)
- **Check installation**: `npm --version`

## Environment Variables

Create a `.env` file in the `ProjectManagement` directory with the following variables:

```env
# Database Configuration
DATABASE_URL=postgresql://username:password@localhost:5432/projectmanagement

# JWT Secret (for authentication)
JWT_SECRET=your_super_secret_jwt_key_change_this_in_production

# Server Configuration
PORT=5000
NODE_ENV=development

# File Upload Configuration
UPLOAD_DIR=uploads
MAX_FILE_SIZE=10485760

# Authentication Mode (LOCAL or LDAP)
AUTH_MODE=LOCAL

# LDAP Configuration (if AUTH_MODE=LDAP)
# LDAP_URL=ldap://your-ldap-server:389
# LDAP_BASE_DN=dc=example,dc=com
# LDAP_BIND_DN=cn=admin,dc=example,dc=com
# LDAP_BIND_PASSWORD=your_ldap_password
```

## Setup Instructions

### Step 1: Install Dependencies

```bash
cd ProjectManagement
npm install
```

### Step 2: Set Up PostgreSQL Database

1. **Create an empty PostgreSQL database:**
   ```bash
   # Connect to PostgreSQL
   psql -U postgres
   
   # Create the empty database (just the container - no tables yet)
   CREATE DATABASE projectmanagement;
   
   # Exit psql
   \q
   ```
   **Important**: You only need to create the empty database. The code will create all tables automatically in the next step.

2. **Update DATABASE_URL in .env:**
   ```env
   DATABASE_URL=postgresql://postgres:your_password@localhost:5432/projectmanagement
   ```

### Step 3: Create Tables Automatically

```bash
npm run db:push
```

**What `npm run db:push` does:**
- Reads your schema definitions from `shared/schema.ts`
- Automatically creates all tables (users, banks, projects, tasks, etc.)
- Creates all columns, indexes, foreign keys, and constraints
- Uses Drizzle ORM's `drizzle-kit push` command
- **You don't need to write any SQL manually!**

The schema file defines tables like:
- `users` - User accounts
- `banks` - Bank entities  
- `projects` - Projects (PAF/SUPPORT types)
- `tasks` - Task items
- `task_comments` - Comments
- `audit_logs` - Audit trail
- And more...

### Step 4: Start the Development Server

```bash
npm run dev
```

The server will start on `http://localhost:5000` (or the port specified in your `.env` file).

## Starting Point

The project entry point is:
- **Backend**: `server/index.ts` - Express.js server
- **Frontend**: `client/src/main.tsx` - React application entry point

The development server runs both frontend and backend:
- Frontend is served via Vite dev server (HMR enabled)
- Backend API runs on the same port (proxy setup)

## Available Scripts

- `npm run dev` - Start development server (frontend + backend)
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run check` - Type check TypeScript files
- `npm run db:push` - Push database schema changes to PostgreSQL

## Database Schema

The project uses the following main tables:
- `users` - User accounts and authentication
- `banks` - Bank entities
- `projects` - Projects (PAF or SUPPORT type)
- `tasks` - Task items
- `task_comments` - Comments on tasks
- `project_attachments` - File attachments
- `audit_logs` - Audit trail for changes

## Features

- ✅ User authentication (JWT-based, LOCAL or LDAP)
- ✅ Bank management (CRUD)
- ✅ Project management (PAF and SUPPORT types)
- ✅ Task management with comments
- ✅ Dashboard with analytics charts
- ✅ Excel import/export
- ✅ Audit logging
- ✅ File attachments
- ✅ Theme customization

## Troubleshooting

### Database Connection Issues
- Ensure PostgreSQL is running: `pg_isready` or check service status
- Verify DATABASE_URL format: `postgresql://user:password@host:port/database`
- Check PostgreSQL logs for connection errors

### Port Already in Use
- Change `PORT` in `.env` file
- Or kill the process using the port: `npx kill-port 5000`

### Missing Dependencies
- Delete `node_modules` and `package-lock.json`
- Run `npm install` again

## Docker Alternative (Optional)

If you prefer using Docker for PostgreSQL:

```bash
# Run PostgreSQL in Docker
docker run --name projectmanagement-db \
  -e POSTGRES_PASSWORD=yourpassword \
  -e POSTGRES_DB=projectmanagement \
  -p 5432:5432 \
  -d postgres:15

# Update DATABASE_URL in .env
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/projectmanagement
```

## Next Steps

1. Create your `.env` file with the required variables
2. Set up PostgreSQL database
3. Run `npm install`
4. Run `npm run db:push` to create tables
5. Run `npm run dev` to start the application
6. Open `http://localhost:5000` in your browser
7. Sign up for a new account (if AUTH_MODE=LOCAL) or login

## File Upload Configuration

### Default Location
By default, uploaded files are stored in the `uploads/` directory relative to where the server runs (i.e., `ProjectManagement/uploads/`).

### Configuration Options

You can configure the upload directory and file size limits via environment variables in your `.env` file:

```env
# Upload directory (relative to project root or absolute path)
UPLOAD_DIR=uploads

# Maximum file size in bytes (default: 10485760 = 10MB)
MAX_FILE_SIZE=10485760
```

**Examples:**
- Relative path: `UPLOAD_DIR=uploads` (default)
- Absolute path: `UPLOAD_DIR=C:\Users\YourName\Documents\uploads`
- Custom relative: `UPLOAD_DIR=../shared-uploads`

**File Storage Details:**
- Files are automatically renamed with a unique prefix: `{timestamp}-{random}-{originalname}`
- The upload directory is created automatically if it doesn't exist
- Allowed file types: PDF, Word (.doc, .docx), Excel (.xls, .xlsx), Images (.png, .jpg, .jpeg, .webp)
- Files are associated with projects and stored in the database via the `project_attachments` table

## Notes

- The project uses **PostgreSQL** (not MSSQL as mentioned in SPEC.md)
- All file uploads are stored in the directory specified by `UPLOAD_DIR` (default: `uploads/`)
- JWT tokens are used for authentication
- The frontend uses React Router for navigation
- Tailwind CSS is used for styling
