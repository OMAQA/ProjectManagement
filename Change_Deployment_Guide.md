# Project Management System - Change Deployment Guide (IIS)

This guide provides a comprehensive overview of how to deploy changes to the production environment hosted on Internet Information Services (IIS). This document assumes the use of `iisnode` to host the Node.js application.

## Table of Contents
1. [Overview of Build Process](#1-overview-of-build-process)
2. [Types of Changes & Required Actions](#2-types-of-changes--required-actions)
3. [Step-by-Step Build & Deployment Process](#3-step-by-step-build--deployment-process)
4. [What Files to Transfer to Production](#4-what-files-to-transfer-to-production)
5. [Database Reflection (Migrations)](#5-database-reflection-migrations)
6. [Troubleshooting & Rollbacks](#6-troubleshooting--rollbacks)

---

## 1. Overview of Build Process

The project is a monolith containing both a React frontend (Vite) and an Express.js backend.
When you run the build command, the build script (`script/build.ts`) does two things:
1. Compiles the React frontend into static HTML/JS/CSS files.
2. Compiles the TypeScript backend code into a single minified `.cjs` file.

The resulting artifact is placed entirely within the `dist/` directory.

---

## 2. Types of Changes & Required Actions

Depending on what was changed in the codebase, different deployment steps are required.

| Type of Change | Examples | Do I need to Build? | Do I need to update Prod DB? |
| :--- | :--- | :--- | :--- |
| **Frontend Only** | UI updates, CSS changes, new React components, text modifications. | **Yes** | **No** |
| **Backend API Only** | New API routes in `server/routes.ts`, new business logic, bug fixes. | **Yes** | **No** |
| **Database Schema** | Adding a new column, creating a new table in `shared/schema.ts`. | **Yes** | **Yes** (`db:push`) |
| **Dependencies** | Installing a new npm package (`npm install some-package`). | **Yes** | **No** |
| **Environment Vars** | Changing an API key, LDAP URL, or DB connection string in `.env`. | **No** | **No** (Just update `.env`) |

---

## 3. Step-by-Step Build & Deployment Process

### Step 3.1: Run the Build (Local or CI Server)
Before moving files to production, you must generate a fresh build.
1. Open a terminal in the root project folder (`ProjectManagement`).
2. Run the build command:
   ```powershell
   npm run build
   ```
3. This creates a fresh `dist/` directory containing:
   - `dist/index.cjs` (The Backend)
   - `dist/public/` (The Frontend static files)

### Step 3.2: Prepare the Production Server (IIS)
1. Open **IIS Manager** on the production server.
2. Locate your site/application under "Sites".
3. **Stop the IIS Site.** Click the "Stop" button in the right-hand action pane. 
   *(Note: This is critical. If you do not stop the site, IIS keeps the `index.cjs` file locked, and you will not be able to overwrite it).*

### Step 3.3: Transfer Files
Copy the necessary files from your local build directly into the physical directory where your IIS site is hosted. (See Section 4 for exactly what to copy).

### Step 3.4: Start the Server
1. Return to **IIS Manager**.
2. Select your site and click **"Start"**.
3. Load the site in your browser to verify the changes have taken effect.

---

## 4. What Files to Transfer to Production

When updating a production IIS server, you do **not** need to copy the entire codebase (e.g., you do not need the `client/` or `server/` source folders). 

Your production IIS directory should look exactly like this:

```text
C:\inetpub\wwwroot\ProjectManagement\ (or your specific physical path)
│
├── dist/                  <-- COPY ENTIRE FOLDER FROM LOCAL (Overwrites old one)
│   ├── index.cjs          
│   └── public/            
│
├── node_modules/          <-- ONLY UPDATE IF dependencies in package.json changed
├── package.json           <-- ONLY UPDATE IF dependencies changed
├── package-lock.json      <-- ONLY UPDATE IF dependencies changed
│
├── .env                   <-- DO NOT OVERWRITE (Keep your production secrets safe)
├── web.config             <-- DO NOT OVERWRITE (Your IIS iisnode configuration)
└── uploads/               <-- DO NOT OVERWRITE (Contains your live user uploads)
```

### The "Standard" Deployment:
If you only changed code (UI or Backend logic) and **did not** add new npm packages:
1. Delete the old `dist/` folder in the IIS directory.
2. Copy the new `dist/` folder into the IIS directory.
3. Restart the site.

### The "Heavy" Deployment (Dependency Changes):
If you installed a new npm package (e.g., `npm install axios`):
1. Copy the `package.json`, `package-lock.json`, and the `dist/` folder to the server.
2. Open a terminal on the production server, navigate to the physical IIS folder.
3. Run `npm install --omit=dev` to update the `node_modules`.
4. Restart the site.

---

## 5. Database Reflection (Migrations)

If your code changes included modifying `shared/schema.ts` (e.g., adding a new table or column), you must apply these structural changes to the production PostgreSQL database.

**Wait to do this step until AFTER you have stopped the IIS site, but BEFORE you start it back up.**

1. Ensure the new code (including the updated `dist/` folder) is inside the production folder.
2. Open a command prompt / PowerShell on the production server.
3. Navigate to the physical IIS folder.
4. Run the database push command:
   ```powershell
   npm run db:push
   ```
   *(Note: This uses Drizzle's push command which reads your production `.env` `DATABASE_URL` and safely alters the production tables without dropping existing data).*

---

## 6. Troubleshooting & Rollbacks

### Rollback Strategy
Always keep a backup of the previous `dist/` folder before overwriting it. If the new deployment crashes:
1. Stop the IIS site.
2. Delete the new `dist/` folder.
3. Restore the backup `dist/` folder.
4. Start the IIS site.

### Common IIS Errors
*   **File locked by another process:** This means `iisnode` is still running. Ensure you stopped the site in IIS Manager. If it still persists, open Task Manager and end any `node.exe` processes.
*   **500 Internal Server Error (iisnode):** Usually means an environment variable is missing, or a database connection failed on startup. Check the `iisnode/` log folder generated in your physical directory to read the Node.js crash stack trace.
*   **UI shows old data/views:** The browser has heavily cached the old frontend bundle. Tell users to perform a hard refresh (`Ctrl + F5`) or ensure your IIS is configured to append cache-busting headers to static files.
