# Docker Deployment Guide - Project Management System

This guide provides step-by-step instructions for deploying the Project Management System to a remote server using Docker, with both frontend and backend in a single container.

## 📋 Table of Contents

1. [Project Overview](#project-overview)
2. [Prerequisites](#prerequisites)
3. [Understanding the Architecture](#understanding-the-architecture)
4. [Pre-Deployment Checklist](#pre-deployment-checklist)
5. [Step-by-Step Deployment Guide](#step-by-step-deployment-guide)
6. [Post-Deployment Verification](#post-deployment-verification)
7. [Troubleshooting](#troubleshooting)

---

## 🎯 Project Overview

### Application Structure
- **Frontend**: React 18 + Vite + Tailwind CSS (served as static files in production)
- **Backend**: Express.js + TypeScript (API server)
- **Database**: PostgreSQL (external, not containerized)
- **Build System**: Multi-stage Docker build (frontend + backend in single container)
- **ORM**: Drizzle ORM with schema-based migrations

### Key Features
- User authentication (JWT, LOCAL/LDAP)
- Project and task management
- File uploads (stored in `uploads/` directory)
- Audit logging
- Database seeding on first startup

---

## 📦 Prerequisites

### On Your Local Machine
1. **Docker Desktop** (or Docker Engine + Docker Compose)
   - Download: https://www.docker.com/products/docker-desktop
   - Verify: `docker --version` and `docker-compose --version`

2. **Git** (to clone/push code)
   - Verify: `git --version`

3. **Access to Remote Server**
   - SSH access configured
   - Docker installed on remote server
   - PostgreSQL server accessible from remote server (can be on same server or remote)

### On Remote Server
1. **Docker & Docker Compose**
   ```bash
   # Ubuntu/Debian
   sudo apt update
   sudo apt install docker.io docker-compose
   sudo systemctl start docker
   sudo systemctl enable docker
   ```

2. **PostgreSQL** (if not already installed)
   - Version 12+ required
   - Database server must be accessible from your application container
   - User with CREATE DATABASE privileges

3. **Network Access**
   - Firewall rules allowing your application port (default: 5000 or 5566)
   - Database port (5432) accessible if PostgreSQL is remote

---

## 🏗️ Understanding the Architecture

### Build Process
1. **Builder Stage**: 
   - Installs all dependencies (dev + production)
   - Builds frontend (React → static files in `dist/public/`)
   - Builds backend (TypeScript → `dist/index.cjs`)

2. **Runtime Stage**:
   - Only production dependencies
   - Copies built artifacts from builder stage
   - Runs Node.js server that serves both API and static files

### Database Initialization Flow
The application uses **Drizzle ORM** which requires:
1. **Empty PostgreSQL database must exist first** (created manually or via script)
2. **Tables created via `npm run db:push`** (reads `shared/schema.ts` and creates all tables)
3. **Data seeding** happens automatically on first startup (if no users exist)

**Important**: The application does NOT automatically create the database - only the tables within an existing database.

### Port Configuration Note
⚠️ **Port Mismatch Identified**:
- Dockerfile exposes port `5566`
- Application listens on `PORT` environment variable (defaults to `5000`)
- docker-compose.yml maps `5566:5566` but sets `PORT=5000`

**Recommendation**: Use consistent port mapping. The application will listen on whatever `PORT` env var is set to.

---

## ✅ Pre-Deployment Checklist

Before starting deployment, ensure you have:

- [ ] Remote server access (SSH)
- [ ] Docker installed on remote server
- [ ] PostgreSQL connection details:
  - [ ] Host/IP address
  - [ ] Port (default: 5432)
  - [ ] Database name (will be created)
  - [ ] Username with CREATE DATABASE privileges
  - [ ] Password
- [ ] Environment variables prepared:
  - [ ] `DATABASE_URL` (PostgreSQL connection string)
  - [ ] `JWT_SECRET` (strong random string for JWT signing)
  - [ ] `PORT` (application port, default: 5000)
  - [ ] `NODE_ENV=production`
  - [ ] `AUTH_MODE` (LOCAL or LDAP)
  - [ ] Optional: `LDAP_URL`, `MAX_FILE_SIZE`, `UPLOAD_DIR`

---

## 🚀 Step-by-Step Deployment Guide

### Step 1: Prepare Environment Variables

**Why**: Environment variables configure the application for production, including database connection, security keys, and runtime settings.

Create a `.env` file on your remote server (or prepare values to set):

```env
# Database Configuration (REQUIRED)
# Format: postgresql://username:password@host:port/database_name
# Note: Database name will be created if it doesn't exist (see Step 3)
DATABASE_URL=postgresql://postgres:your_secure_password@postgres-host:5432/projectmanagement

# JWT Secret (REQUIRED - Use a strong random string)
# Generate with: openssl rand -base64 32
JWT_SECRET=your_super_secret_jwt_key_change_this_to_random_string

# Server Configuration
PORT=5000
NODE_ENV=production

# Authentication Mode (LOCAL or LDAP)
AUTH_MODE=LOCAL

# File Upload Configuration (Optional)
UPLOAD_DIR=/app/uploads
MAX_FILE_SIZE=10485760

# LDAP Configuration (Only if AUTH_MODE=LDAP)
# LDAP_URL=ldap://your-ldap-server:389
```

**Security Note**: Never commit `.env` files to Git. Store them securely on the server.

---

### Step 2: Transfer Project Files to Remote Server

**Why**: You need the source code on the remote server to build the Docker image.

**Option A: Using Git (Recommended)**
```bash
# On remote server
cd /opt  # or your preferred directory
git clone <your-repository-url> ProjectManagement
cd ProjectManagement/ProjectManagement
```

**Option B: Using SCP**
```bash
# From local machine
scp -r ProjectManagement user@remote-server:/opt/
# Then SSH to server
ssh user@remote-server
cd /opt/ProjectManagement/ProjectManagement
```

**Option C: Build Locally and Push Image**
```bash
# Build image locally
docker build -t projmgmt-app:latest .

# Tag for registry (if using Docker Hub)
docker tag projmgmt-app:latest yourusername/projmgmt-app:latest
docker push yourusername/projmgmt-app:latest

# On remote server, pull image
docker pull yourusername/projmgmt-app:latest
```

---

### Step 3: Create PostgreSQL Database

**Why**: The application requires an empty PostgreSQL database to exist before it can create tables. Drizzle ORM creates tables but not the database itself.

**On Remote Server (if PostgreSQL is local):**
```bash
# Connect to PostgreSQL
sudo -u postgres psql
# Or: psql -U postgres -h localhost

# Create database
CREATE DATABASE projectmanagement;

# Verify creation
\l  # Lists all databases

# Exit
\q
```

**If PostgreSQL is on a different server:**
```bash
# Connect remotely
psql -U postgres -h <postgres-host-ip> -p 5432

# Create database
CREATE DATABASE projectmanagement;
\q
```

**If you don't have direct PostgreSQL access:**
You can create the database programmatically using a simple script or ask your database administrator to create an empty database named `projectmanagement`.

**Important**: The database must be empty (no tables). The application will create all tables automatically.

---

### Step 4: Understanding Environment Variables in Docker

**Why**: This is a critical concept! The `.dockerignore` file excludes `.env` from being copied into the Docker image (which is correct for security), but Docker Compose reads `.env` from the **host filesystem** at runtime.

**Key Concept - Two Different Things**:

1. **Build Time (Docker Image)**:
   - `.dockerignore` prevents `.env` from being copied INTO the image ✅ (Good! Keeps secrets out of the image)
   - The `.env` file is NOT inside the container

2. **Runtime (Docker Compose)**:
   - Docker Compose reads `.env` from the **HOST filesystem** (where you run `docker-compose up`)
   - Docker Compose passes these as environment variables to the container
   - The application reads them via `process.env` (Node.js environment variables)

**How it Works**:
```yaml
# docker-compose.yml uses ${VAR} syntax
environment:
  DATABASE_URL: ${DATABASE_URL}  # Reads from HOST's .env file or shell environment
```

Docker Compose automatically looks for a `.env` file in the same directory as `docker-compose.yml` and uses it for variable substitution. The variables are then passed to the container as environment variables.

**So the `.env` file must be**:
- ✅ Present on the **HOST filesystem** (where you run docker-compose)
- ❌ NOT inside the Docker image (excluded by .dockerignore - this is correct!)
- ✅ Read by Docker Compose at runtime
- ✅ Passed to container as environment variables

---

### Step 5: Update docker-compose.yml for Remote Deployment

**Why**: The existing docker-compose.yml may need adjustments for remote server deployment, including correct port mapping and environment variables.

Review and update `docker-compose.yml`:

```yaml
version: '3.8'

services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    # Or use pre-built image:
    # image: projmgmt-app:latest
    container_name: projmgmt-app
    restart: unless-stopped
    ports:
      - "5000:5000"  # Changed to match PORT env var
    environment:
      DATABASE_URL: ${DATABASE_URL}  # Reads from .env file on HOST
      NODE_ENV: production
      PORT: 5000
      JWT_SECRET: ${JWT_SECRET}  # Reads from .env file on HOST
      AUTH_MODE: ${AUTH_MODE:-LOCAL}
      LDAP_URL: ${LDAP_URL:-}
      UPLOAD_DIR: /app/uploads
      MAX_FILE_SIZE: ${MAX_FILE_SIZE:-10485760}
    volumes:
      - ./uploads:/app/uploads  # Persist uploads outside container
```

**Key Changes Explained**:
- Port mapping `5000:5000` matches the `PORT` environment variable
- `${VARIABLE}` syntax automatically reads from `.env` file in the same directory as docker-compose.yml (on the HOST filesystem)
- Docker Compose reads `.env` automatically - no need for `env_file:` directive when using `${VAR}` syntax
- Volume mount for `uploads/` ensures files persist when container restarts

---

### Step 6: Create .env File on Remote Server

**Why**: Docker Compose reads the `.env` file from the HOST filesystem (same directory as docker-compose.yml) and passes the values as environment variables to the container. The `.env` file is NOT copied into the image (that's why it's in `.dockerignore`), but Docker Compose reads it from the host at runtime.

```bash
# On remote server, in project directory
nano .env  # or use vi, vim, etc.
```

Paste your environment variables (from Step 1). Save and exit.

**Verify file permissions** (security best practice):
```bash
chmod 600 .env  # Only owner can read/write
```

---

### Step 7: Build Docker Image

**Why**: The Dockerfile uses a multi-stage build to create an optimized production image with only necessary files.

```bash
# In project directory on remote server
docker-compose build

# Or build directly:
docker build -t projmgmt-app:latest .
```

**What happens during build**:
1. **Stage 1 (builder)**: 
   - Installs Node.js dependencies
   - Builds React frontend → `dist/public/`
   - Compiles TypeScript backend → `dist/index.cjs`
2. **Stage 2 (runtime)**:
   - Copies only built artifacts
   - Installs production dependencies only
   - Creates optimized image (~200-300MB vs 1GB+)

**Build time**: Typically 3-5 minutes depending on server resources.

---

### Step 8: Initialize Database Schema

**Why**: Before starting the application, we need to create all database tables. The application uses Drizzle ORM which requires running `drizzle-kit push` to create tables from the schema.

**Option A: Using Docker Container (Recommended)**

Since the built container doesn't have `drizzle-kit` (it's a dev dependency), we need to run it in a temporary container:

```bash
# Run db:push in a temporary container with dev dependencies
docker run --rm \
  --env-file .env \
  -v $(pwd):/app \
  -w /app \
  node:20-alpine sh -c "
    npm ci && \
    npm run db:push
  "
```

**Option B: Install Node.js on Server Temporarily**

```bash
# Install Node.js (if not installed)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Install dependencies and run migration
npm install
npm run db:push

# Optional: Remove Node.js if you want to keep server minimal
# sudo apt remove nodejs
```

**Option C: Use Docker Compose with Override**

Create `docker-compose.db-init.yml`:
```yaml
version: '3.8'
services:
  db-init:
    build:
      context: .
      dockerfile: Dockerfile
    command: sh -c "npm install && npm run db:push"
    environment:
      DATABASE_URL: ${DATABASE_URL}
    env_file:
      - .env
```

Run: `docker-compose -f docker-compose.db-init.yml run --rm db-init`

**What `db:push` does**:
- Reads schema from `shared/schema.ts`
- Connects to database using `DATABASE_URL`
- Creates all tables: `users`, `banks`, `projects`, `tasks`, `task_comments`, `project_attachments`, `audit_logs`
- Creates indexes, foreign keys, and constraints
- **Safe to run multiple times** (won't duplicate tables)

**Verify tables were created**:
```bash
psql -U postgres -d projectmanagement -c "\dt"
# Should list all tables
```

---

### Step 9: Start the Application Container

**Why**: Start the application with proper configuration and restart policies.

```bash
# Start container in background
docker-compose up -d

# View logs
docker-compose logs -f

# Check container status
docker-compose ps
```

**What happens on startup**:
1. Container starts and runs `node dist/index.cjs`
2. Server connects to PostgreSQL database
3. Application checks if database is seeded (checks if users exist)
4. If no users exist, seeds initial data:
   - Admin user: `admin@example.com` / `admin123`
   - Sample bank: "Global Bank"
   - Sample projects and tasks
5. Server starts listening on configured port (default: 5000)
6. Frontend static files served from `/` route
7. API endpoints available at `/api/*`

---

### Step 10: Configure Firewall (if needed)

**Why**: Allow external access to your application port.

```bash
# Ubuntu/Debian (UFW)
sudo ufw allow 5000/tcp
sudo ufw status

# CentOS/RHEL (firewalld)
sudo firewall-cmd --permanent --add-port=5000/tcp
sudo firewall-cmd --reload

# If using cloud provider (AWS, GCP, Azure):
# Configure security groups/firewall rules in their respective consoles
```

---

### Step 11: Verify Deployment

**Why**: Ensure everything is working correctly before declaring deployment successful.

1. **Check Container Status**:
   ```bash
   docker-compose ps
   # Should show: State: Up, Status: healthy or running
   ```

2. **Check Application Logs**:
   ```bash
   docker-compose logs -f app
   # Look for: "Server started on port 5000 in production mode"
   # No error messages about database connection
   ```

3. **Test Database Connection**:
   ```bash
   docker-compose exec app node -e "
     const { Pool } = require('pg');
     const pool = new Pool({ connectionString: process.env.DATABASE_URL });
     pool.query('SELECT COUNT(*) FROM users', (err, res) => {
       if (err) { console.error(err); process.exit(1); }
       console.log('Database connected! Users:', res.rows[0].count);
       process.exit(0);
     });
   "
   ```

4. **Test HTTP Endpoint**:
   ```bash
   # From server
   curl http://localhost:5000/api/health  # If health endpoint exists
   curl http://localhost:5000/  # Should return HTML (React app)
   ```

5. **Test from Browser**:
   - Open: `http://your-server-ip:5000`
   - Should see login page
   - Login with: `admin@example.com` / `admin123`
   - Verify dashboard loads

6. **Check File Uploads Directory**:
   ```bash
   docker-compose exec app ls -la /app/uploads
   # Directory should exist and be writable
   ```

---

## 🔍 Post-Deployment Verification

### Health Checks

1. **Application Health**:
   ```bash
   # Check if container is running
   docker ps | grep projmgmt-app
   
   # Check resource usage
   docker stats projmgmt-app --no-stream
   
   # Check logs for errors
   docker-compose logs --tail=100 app | grep -i error
   ```

2. **Database Connectivity**:
   ```bash
   # Test connection from container
   docker-compose exec app node -e "
     require('pg').Pool({connectionString:process.env.DATABASE_URL})
       .query('SELECT 1', (e,r) => process.exit(e?1:0));
   "
   ```

3. **API Endpoints**:
   ```bash
   # Test authentication endpoint
   curl -X POST http://localhost:5000/api/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"admin@example.com","password":"admin123"}'
   ```

---

## 🔧 Troubleshooting

### Issue: Container Fails to Start

**Symptoms**: `docker-compose ps` shows `Exit 1` or `Restarting`

**Solutions**:
```bash
# Check logs
docker-compose logs app

# Common causes:
# 1. DATABASE_URL incorrect or database unreachable
#    - Verify: docker-compose exec app echo $DATABASE_URL
#    - Test: psql $DATABASE_URL -c "SELECT 1"

# 2. Port already in use
#    - Check: sudo netstat -tlnp | grep 5000
#    - Change PORT in .env or docker-compose.yml

# 3. Missing environment variables
#    - Verify: docker-compose exec app env | grep DATABASE_URL
```

---

### Issue: Database Connection Error

**Symptoms**: Logs show "DATABASE_URL must be set" or connection timeout

**Solutions**:
1. **Verify DATABASE_URL format**:
   ```
   Format: postgresql://username:password@host:port/database
   Example: postgresql://postgres:mypass@localhost:5432/projectmanagement
   ```

2. **Test connection from server**:
   ```bash
   psql $DATABASE_URL -c "SELECT 1"
   ```

3. **Check PostgreSQL is accessible**:
   ```bash
   # If PostgreSQL is on same server
   sudo systemctl status postgresql
   
   # If PostgreSQL is remote
   telnet <postgres-host> 5432
   # Or: nc -zv <postgres-host> 5432
   ```

4. **Check PostgreSQL configuration** (if local):
   ```bash
   # Edit: /etc/postgresql/*/main/postgresql.conf
   # Ensure: listen_addresses = '*' or 'localhost'
   
   # Edit: /etc/postgresql/*/main/pg_hba.conf
   # Add: host all all 0.0.0.0/0 md5
   # Restart: sudo systemctl restart postgresql
   ```

---

### Issue: Tables Not Created / Database Schema Missing

**Symptoms**: Application starts but API returns errors about missing tables

**Solutions**:
1. **Verify database exists**:
   ```bash
   psql -U postgres -l | grep projectmanagement
   ```

2. **Re-run database initialization**:
   ```bash
   # See Step 7 for options
   docker run --rm --env-file .env -v $(pwd):/app -w /app node:20-alpine sh -c "npm ci && npm run db:push"
   ```

3. **Check schema file exists**:
   ```bash
   ls -la shared/schema.ts
   ```

4. **Verify DATABASE_URL points to correct database**:
   ```bash
   echo $DATABASE_URL
   # Database name should match the one you created
   ```

---

### Issue: Frontend Not Loading / 404 Errors

**Symptoms**: Browser shows 404 or blank page

**Solutions**:
1. **Verify build completed**:
   ```bash
   docker-compose exec app ls -la dist/public/
   # Should see index.html and other assets
   ```

2. **Check NODE_ENV**:
   ```bash
   docker-compose exec app echo $NODE_ENV
   # Should be: production
   ```

3. **Rebuild if needed**:
   ```bash
   docker-compose build --no-cache
   docker-compose up -d
   ```

4. **Check server logs for routing errors**:
   ```bash
   docker-compose logs app | grep -i "static\|404"
   ```

---

### Issue: File Uploads Not Working

**Symptoms**: Uploads fail or files not accessible

**Solutions**:
1. **Check uploads directory exists and is writable**:
   ```bash
   docker-compose exec app ls -la /app/uploads
   docker-compose exec app touch /app/uploads/test.txt
   ```

2. **Verify volume mount**:
   ```bash
   docker-compose exec app mount | grep uploads
   # Should show volume mount
   ```

3. **Check permissions**:
   ```bash
   # On host
   ls -la uploads/
   chmod 755 uploads/
   ```

4. **Check MAX_FILE_SIZE**:
   ```bash
   docker-compose exec app echo $MAX_FILE_SIZE
   # Default: 10485760 (10MB)
   ```

---

### Issue: Port Already in Use

**Symptoms**: `docker-compose up` fails with "port is already allocated"

**Solutions**:
```bash
# Find process using port
sudo lsof -i :5000
# Or: sudo netstat -tlnp | grep 5000

# Kill process (if safe to do so)
sudo kill -9 <PID>

# Or change port in .env and docker-compose.yml
# PORT=5001
# ports: "5001:5001"
```

---

### Issue: Container Keeps Restarting

**Symptoms**: `docker ps` shows `Restarting (1) ...` status

**Solutions**:
```bash
# Check exit code and logs
docker-compose logs --tail=50 app

# Common causes:
# - Application crashes on startup
# - Missing environment variables
# - Database connection fails
# - Port conflict

# Temporarily remove restart policy to see error:
# Edit docker-compose.yml: restart: "no"
# docker-compose up (not -d) to see output
```

---

## 📝 Maintenance & Updates

### Updating the Application

```bash
# 1. Pull latest code
git pull origin main

# 2. Rebuild image
docker-compose build

# 3. Stop old container
docker-compose down

# 4. Start new container
docker-compose up -d

# 5. Check logs
docker-compose logs -f
```

### Database Migrations

If schema changes are made:
```bash
# Run migration (see Step 7)
docker run --rm --env-file .env -v $(pwd):/app -w /app node:20-alpine sh -c "npm ci && npm run db:push"
```

### Backup Database

```bash
# Create backup
pg_dump $DATABASE_URL > backup_$(date +%Y%m%d).sql

# Restore backup
psql $DATABASE_URL < backup_20240101.sql
```

### View Logs

```bash
# Real-time logs
docker-compose logs -f app

# Last 100 lines
docker-compose logs --tail=100 app

# Logs since specific time
docker-compose logs --since 30m app
```

### Stop/Start/Restart

```bash
# Stop
docker-compose stop

# Start
docker-compose start

# Restart
docker-compose restart

# Stop and remove containers
docker-compose down

# Stop, remove containers, and volumes
docker-compose down -v  # ⚠️ This removes uploads volume!
```

---

## 🔒 Security Considerations

1. **Environment Variables**:
   - Never commit `.env` to Git
   - Use strong `JWT_SECRET` (generate with `openssl rand -base64 32`)
   - Restrict `.env` file permissions: `chmod 600 .env`

2. **Database**:
   - Use strong PostgreSQL passwords
   - Restrict database access (firewall rules, pg_hba.conf)
   - Consider using SSL connections: `DATABASE_URL=postgresql://user:pass@host/db?sslmode=require`

3. **Application**:
   - Change default admin password immediately after first login
   - Keep Docker images updated
   - Use reverse proxy (nginx/traefik) with SSL/TLS in production
   - Implement rate limiting (consider adding to application)

4. **File Uploads**:
   - Validate file types and sizes
   - Scan uploads for malware (consider ClamAV)
   - Store uploads outside container with proper backups

---

## 🌐 Production Recommendations

1. **Reverse Proxy (nginx/traefik)**:
   - SSL/TLS termination
   - Rate limiting
   - Static file caching
   - Domain name routing

2. **Process Manager**:
   - Docker Compose is fine for small deployments
   - Consider Kubernetes for larger scale
   - Or use Docker Swarm for multi-host

3. **Monitoring**:
   - Set up log aggregation (ELK, Loki, etc.)
   - Monitor container health
   - Database performance monitoring
   - Application metrics (Prometheus/Grafana)

4. **Backups**:
   - Regular database backups (automated cron job)
   - Backup uploads directory
   - Test restore procedures

5. **Scaling**:
   - Use external database (not in container) for production
   - Consider separate file storage (S3, etc.) instead of volume mounts
   - Load balancer for multiple app instances

---

## 📞 Support

If you encounter issues not covered in this guide:

1. Check application logs: `docker-compose logs app`
2. Check Docker logs: `docker logs projmgmt-app`
3. Verify environment variables: `docker-compose exec app env`
4. Test database connection independently
5. Review this troubleshooting section

---

## ✅ Deployment Checklist Summary

- [ ] Prerequisites installed (Docker, PostgreSQL)
- [ ] Environment variables prepared (.env file)
- [ ] Project files on remote server
- [ ] PostgreSQL database created (empty)
- [ ] Docker image built successfully
- [ ] Database schema initialized (tables created)
- [ ] Container started and running
- [ ] Application accessible via browser
- [ ] Can login with admin credentials
- [ ] File uploads working
- [ ] Firewall configured
- [ ] Logs checked (no errors)

---

**Deployment Complete! 🎉**

Your Project Management System should now be running on your remote server.
