# Local Setup Guide for Project Management Application

This guide provides step-by-step instructions on how to set up the Project Management application locally, starting from cloning the GitHub repository to running the application.

## Prerequisites

Before starting, ensure you have the following installed on your local machine:
- **Git**: For cloning the repository.
- **Node.js**: Version 18.x or higher.
- **PostgreSQL**: Version 12 or higher (or Docker if you prefer to run Postgres in a container).
- **Antigravity IDE / Extension**: To view the project and receive AI assistance.

---

## 1. Downloading and Cloning the GitHub Repo

First, you need to download the source code from GitHub to your local machine.

1. Open your terminal or command prompt (or use the terminal inside your Antigravity environment).
2. Run the following command to clone the repository:
   ```bash
   git clone <repository_url>
   ```
   *(Note: Replace `<repository_url>` with the actual URL of the GitHub repository)*
3. Navigate into the cloned project directory:
   ```bash
   cd ProjectManagement
   ```
4. **Open with Antigravity**: Open this directory inside your IDE where Antigravity is installed.

---

## 2. Installing Dependencies

The application uses Node.js, so you need to install the required Node packages.

1. In your terminal, ensure you are in the `ProjectManagement` root folder.
2. Run the following command:
   ```bash
   npm install
   ```
   *This will download and install all the necessary dependencies defined in `package.json` for both the server and the React client.*

---

## 3. Setting Up the PostgreSQL Database

You need an empty PostgreSQL database for the application to connect to.

### Option A: Using Local PostgreSQL Installation
1. Open up `psql`, pgAdmin, or your preferred PostgreSQL client.
2. Log in with your `postgres` user.
3. Create a new empty database (e.g., `projmgmt2` or `projectmanagement`):
   ```sql
   CREATE DATABASE projmgmt2;
   ```
   *(You only need to create the database itself; the tables will be created automatically later.)*

### Option B: Using Docker
If you prefer Docker, you can spin up a Postgres instance quickly:
```bash
docker run --name projectmanagement-db -e POSTGRES_PASSWORD=yourpassword -e POSTGRES_DB=projmgmt2 -p 5432:5432 -d postgres:15
```

---

## 4. Setting up Configuration (.env)

The application requires environment variables to connect to the database and set other configuration settings.

1. Create a new file named `.env` in the root of the `ProjectManagement` folder.
2. Add the following variables (adjust the `DATABASE_URL` with your actual Postgres username, password, and database name):

```env
# Database Configuration
# Format: postgresql://<user>:<password>@localhost:<port>/<dbname>
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/projmgmt2

# JWT Secret (for authentication)
JWT_SECRET=your_super_secret_jwt_key

# Server Configuration
PORT=5566
NODE_ENV=development

# File Upload Configuration
UPLOAD_DIR=uploads
MAX_FILE_SIZE=10485760

# Authentication Mode (LOCAL or LDAP)
AUTH_MODE=LOCAL

# (Optional) Email SMTP config if you are testing email notifications
# SMTP_HOST=smtp.office365.com
# SMTP_PORT=587
# SMTP_USER=your_email@domain.com
# SMTP_PASS=your_password
# SMTP_FROM=your_email@domain.com
```

---

## 5. Creating Database Tables

The project uses Drizzle ORM to manage the database schema. You don't need to write SQL to create tables.

1. Run the following command in your terminal:
   ```bash
   npm run db:push
   ```
   *This reads the schema from `shared/schema.ts` and automatically creates all required tables (users, banks, projects, tasks, audit_logs, etc.) in your PostgreSQL database.*

---

## 6. Running the Application Locally

Now that the code is downloaded, dependencies are installed, and the database is configured, you are ready to start the application.

1. Run the development server:
   ```bash
   npm run dev
   ```
2. The terminal will start both the Express.js backend and the Vite (React) frontend. 
3. Open your web browser and navigate to:
   ```text
   http://localhost:5566
   ```
   *(If you configured a different `PORT` in your `.env` file, go to `http://localhost:<YOUR_PORT>` instead)*

4. You can now use the application! If you set `AUTH_MODE=LOCAL`, you can sign up to create a new admin account directly from the UI.
