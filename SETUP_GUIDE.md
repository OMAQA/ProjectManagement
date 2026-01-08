# Quick Setup Guide

## Missing Prerequisites Checklist

### ✅ Required Software

1. **Node.js** (v18+)
   - Download: https://nodejs.org/
   - Verify: `node --version`

2. **PostgreSQL** (v12+)
   - Download: https://www.postgresql.org/download/windows/
   - Or use Docker: `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:15`
   - Verify: `psql --version`

3. **npm** (comes with Node.js)
   - Verify: `npm --version`

## Quick Start (5 Steps)

### 1. Install Node.js dependencies
```bash
cd ProjectManagement
npm install
```

### 2. Create PostgreSQL database (empty database only)
```sql
-- Connect to PostgreSQL
psql -U postgres

-- Create the empty database (this is just the container)
CREATE DATABASE projectmanagement;
\q
```
**Note**: This creates an empty database. The tables will be created automatically in step 4.

### 3. Create `.env` file
Create `ProjectManagement/.env`:
```env
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/projectmanagement
JWT_SECRET=your_secret_key_here
PORT=5000
NODE_ENV=development
AUTH_MODE=LOCAL
```

### 4. Create tables automatically
```bash
npm run db:push
```
**What this does**: 
- Reads `shared/schema.ts` (your table definitions)
- Automatically creates all tables, columns, indexes, and foreign keys in PostgreSQL
- No need to write SQL manually - Drizzle ORM handles it!

### 5. Start development server
```bash
npm run dev
```

Visit: http://localhost:5000

## Project Starting Point

- **Backend Entry**: `server/index.ts` (Express server)
- **Frontend Entry**: `client/src/main.tsx` (React app)
- **Database Schema**: `shared/schema.ts` (Drizzle ORM)
- **Main Routes**: `server/routes.ts` (API endpoints)

## Tech Stack Summary

- **Frontend**: React 18 + Vite + Tailwind CSS
- **Backend**: Express.js + TypeScript
- **Database**: PostgreSQL (using Drizzle ORM)
- **Authentication**: JWT (supports LOCAL and LDAP)
- **File Upload**: Multer (stored in `uploads/` folder)

## Common Issues

| Issue | Solution |
|-------|----------|
| Database connection error | Check PostgreSQL is running and DATABASE_URL is correct |
| Port 5000 in use | Change PORT in `.env` file |
| Module not found | Run `npm install` again |
| TypeScript errors | Run `npm run check` to see details |
