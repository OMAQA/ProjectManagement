# Docker Setup - Quick Start

This setup automates database schema initialization. The only manual step is creating the PostgreSQL database.

## Quick Deployment Steps

### 1. Create PostgreSQL Database (Manual Step)

```bash
# Connect to PostgreSQL
psql -U postgres

# Create empty database
CREATE DATABASE projectmanagement;
\q
```

### 2. Create .env File

Create `.env` file in the project directory:

```env
DATABASE_URL=postgresql://username:password@host:5432/projectmanagement
JWT_SECRET=your_secret_key_here
PORT=5000
NODE_ENV=production
AUTH_MODE=LOCAL
```

### 3. Build and Run

```bash
# Build the Docker image
docker-compose build

# Start the container
docker-compose up -d

# View logs
docker-compose logs -f
```

That's it! The container will:
1. ✅ Automatically run database migrations on startup
2. ✅ Create all tables if they don't exist
3. ✅ Start the application server

## What Changed

- **docker-entrypoint.sh**: New entrypoint script that runs `npm run db:push` before starting the server
- **Dockerfile**: Updated to include drizzle-kit and TypeScript for migrations, uses entrypoint script
- **docker-compose.yml**: Fixed port mapping (5000:5000), uses build instead of pre-built image

## Notes

- Database migrations run automatically on every container start (safe to run multiple times)
- If migrations fail (e.g., database not ready), the container will still start
- The application will seed initial data on first startup if no users exist
