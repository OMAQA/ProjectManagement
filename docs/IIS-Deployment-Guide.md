# Windows IIS Deployment Guide - Complete Production Setup

## Project Management Application

This guide provides step-by-step instructions for deploying a Node.js Express application on Windows IIS with full logging, debugging, and troubleshooting support.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Prerequisites Installation](#2-prerequisites-installation)
3. [Application Deployment](#3-application-deployment)
4. [IIS Configuration](#4-iis-configuration)
5. [Web.config Setup](#5-webconfig-setup)
6. [Folder Permissions](#6-folder-permissions)
7. [Environment Variables](#7-environment-variables)
8. [How to Enable Logs and Where to Find Them](#8-how-to-enable-logs-and-where-to-find-them)
9. [How to See Real Error Messages (Disable Generic 500)](#9-how-to-see-real-error-messages)
10. [Common Causes of HTTP 500 in IIS](#10-common-causes-of-http-500-in-iis)
11. [If You Still Get 500 - Diagnostic Flow](#11-if-you-still-get-500---diagnostic-flow)
12. [LDAPS Configuration](#12-ldaps-configuration)
13. [Validation Checklist](#13-validation-checklist)
14. [Deploying Updates (Incremental)](#14-deploying-updates-incremental)
15. [Remote Deployment & Access](#15-remote-deployment--access)

---

## 1. Project Overview

### What This Application Is
- **Backend**: Node.js Express.js API server (TypeScript compiled to JavaScript)
- **Frontend**: React SPA built with Vite (static files)
- **Database**: PostgreSQL (external)

### How IIS Hosts Node.js Applications
IIS cannot run Node.js directly. You need **iisnode**, a native IIS module that:
- Spawns and manages Node.js processes
- Forwards HTTP requests to Node.js
- Captures stdout/stderr for logging
- Handles process recycling and health monitoring

### Architecture Diagram
```
[Browser] → [IIS:80/443] → [iisnode module] → [Node.js process:internal] → [PostgreSQL]
```

---

## 2. Prerequisites Installation

### 2.1 Install Node.js

1. Download Node.js LTS (18.x or 20.x) from https://nodejs.org
2. Run the installer with default options
3. **Verify installation** - Open Command Prompt as Administrator:
   ```cmd
   node --version
   npm --version
   ```
   Both commands should display version numbers.

4. **Add Node.js to System PATH** (if not already):
   - Open **System Properties** → **Advanced** → **Environment Variables**
   - Under **System variables**, find **Path**
   - Click **Edit** → **New**
   - Add: `C:\Program Files\nodejs\`
   - Click **OK** on all dialogs
   - Close and reopen Command Prompt to apply

### 2.2 Install IIS with Required Features

Open **PowerShell as Administrator** and run:

```powershell
# Install IIS with all required features
Install-WindowsFeature -Name Web-Server -IncludeManagementTools
Install-WindowsFeature -Name Web-WebSockets
Install-WindowsFeature -Name Web-Asp-Net45
Install-WindowsFeature -Name Web-ISAPI-Ext
Install-WindowsFeature -Name Web-ISAPI-Filter
Install-WindowsFeature -Name Web-Mgmt-Console
Install-WindowsFeature -Name Web-Http-Tracing

# Verify installation
Get-WindowsFeature Web-* | Where-Object {$_.Installed -eq $true}
```

### 2.3 Install iisnode

1. Download iisnode from: https://github.com/Azure/iisnode/releases
   - Download `iisnode-full-v0.2.26-x64.msi` (or latest version)

2. Run the installer with default options

3. **Verify installation**:
   - Open **IIS Manager**
   - Click on your server name in the left panel
   - Double-click **Modules** in the center panel
   - Verify **iisnode** appears in the list

### 2.4 Install URL Rewrite Module

1. Download from: https://www.iis.net/downloads/microsoft/url-rewrite
2. Run the installer
3. **Verify**: In IIS Manager, select a site → **URL Rewrite** should appear in Features View

### 2.5 Restart IIS

Open Command Prompt as Administrator:
```cmd
iisreset
```

---

## 3. Application Deployment

### 3.1 Build the Application (On Development Machine)

```bash
npm install
npm run build
```

This creates a `dist/` folder with compiled JavaScript.

### 3.2 Create Application Directory on Server

Open PowerShell as Administrator:
```powershell
New-Item -Path "C:\inetpub\wwwroot\projectmanagement" -ItemType Directory -Force
New-Item -Path "C:\inetpub\wwwroot\projectmanagement\uploads" -ItemType Directory -Force
New-Item -Path "C:\inetpub\wwwroot\projectmanagement\logs" -ItemType Directory -Force
New-Item -Path "C:\inetpub\wwwroot\projectmanagement\iisnode" -ItemType Directory -Force
```

### 3.3 Copy Application Files

Copy these from your development machine to `C:\inetpub\wwwroot\projectmanagement\`:

```
├── dist/
│   ├── index.cjs          (compiled backend entry point)
│   └── public/            (compiled frontend static files)
├── node_modules/          (or run npm install on server)
├── package.json
├── package-lock.json
├── shared/                (contains schema.ts for database)
├── drizzle.config.ts      (database configuration)
├── uploads/               (empty directory for file uploads)
├── .env                   (create this - see Section 7)
└── web.config             (create this - see Section 5)
```

### 3.4 Install Dependencies on Server

Open Command Prompt in the application directory:
```cmd
cd C:\inetpub\wwwroot\projectmanagement
npm install --production
```

---

## 4. IIS Configuration

### 4.1 Create Application Pool

1. Open **IIS Manager** (run `inetmgr` from Start menu)

2. In left panel, expand your server name

3. Right-click **Application Pools** → **Add Application Pool**:
   - **Name**: `ProjectManagementPool`
   - **.NET CLR version**: **No Managed Code** ← CRITICAL for Node.js
   - **Managed pipeline mode**: Integrated
   - Click **OK**

4. Right-click the new pool → **Advanced Settings**:
   - **General → Start Mode**: `AlwaysRunning`
   - **Process Model → Identity**: `ApplicationPoolIdentity` (default) or a service account
   - **Process Model → Idle Time-out (minutes)**: `0` (disable idle shutdown)
   - **Recycling → Regular Time Interval (minutes)**: `0` or `1740` (29 hours)
   - Click **OK**

### 4.2 Create Website

1. In IIS Manager, right-click **Sites** → **Add Website**:
   - **Site name**: `ProjectManagement`
   - **Application pool**: Select `ProjectManagementPool`
   - **Physical path**: `C:\inetpub\wwwroot\projectmanagement`
   - **Binding**:
     - Type: `http` (or `https` for production)
     - IP address: `All Unassigned`
     - Port: `80` (or your desired port)
     - Host name: Leave blank for now
   - Click **OK**

2. If port 80 is in use by Default Web Site:
   - Select **Default Web Site** → **Stop** (in right panel)
   - Or change your site to a different port (e.g., 8080)

### 4.3 Stop Default Web Site (Optional)

If you want to use port 80:
1. Select **Default Web Site** in left panel
2. Click **Stop** in right Actions panel

---

## 5. Web.config Setup

Create `C:\inetpub\wwwroot\projectmanagement\web.config`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <system.webServer>
    
    <!-- Handler for Node.js via iisnode -->
    <handlers>
      <add name="iisnode" path="dist/index.cjs" verb="*" modules="iisnode" />
    </handlers>
    
    <!-- URL Rewrite rules -->
    <rewrite>
      <rules>
        <!-- Don't rewrite requests for static files that exist -->
        <rule name="StaticContent" stopProcessing="true">
          <match url="^(?!api/).*\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot|map)$" />
          <conditions>
            <add input="{REQUEST_FILENAME}" matchType="IsFile" />
          </conditions>
          <action type="None" />
        </rule>
        
        <!-- Send all other requests to Node.js -->
        <rule name="DynamicContent" stopProcessing="true">
          <match url=".*" />
          <conditions>
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
          </conditions>
          <action type="Rewrite" url="dist/index.cjs" />
        </rule>
      </rules>
    </rewrite>
    
    <!-- iisnode configuration -->
    <iisnode 
      nodeProcessCommandLine="&quot;C:\Program Files\nodejs\node.exe&quot;"
      interceptor="&quot;%programfiles%\iisnode\interceptor.js&quot;"
      node_env="production"
      loggingEnabled="true"
      logDirectory="iisnode"
      debuggingEnabled="false"
      devErrorsEnabled="true"
      flushResponse="false"
      watchedFiles="web.config;*.js;*.cjs"
      enableXFF="true"
    />
    
    <!-- Error handling - ENABLE DETAILED ERRORS FOR DEBUGGING -->
    <httpErrors errorMode="Detailed" existingResponse="PassThrough" />
    
    <!-- Security settings -->
    <security>
      <requestFiltering>
        <requestLimits maxAllowedContentLength="52428800" />
        <hiddenSegments>
          <add segment="node_modules" />
          <add segment=".env" />
        </hiddenSegments>
      </requestFiltering>
    </security>
    
    <!-- Directory browsing disabled -->
    <directoryBrowse enabled="false" />
    
  </system.webServer>
  
  <!-- Environment Variables for Node.js process -->
  <appSettings>
    <!-- Note: PORT is managed by iisnode automatically (named pipe) -->
    <!-- Do NOT set PORT here - iisnode provides it -->
    <add key="NODE_ENV" value="production" />
    <add key="DATABASE_URL" value="postgresql://username:password@hostname:5432/database_name" />
    <add key="JWT_SECRET" value="your-32-character-minimum-secret-key" />
    <add key="AUTH_MODE" value="LOCAL" />
    <add key="ADMIN_EMAILS" value="admin@example.com,manager@example.com" />
    <add key="LDAP_URL" value="ldaps://your-ldap-server:636" />
    <add key="LDAP_IP" value="192.168.43.25" />
    <add key="UPLOAD_DIR" value="uploads" />
    <add key="MAX_FILE_SIZE" value="10485760" />
    <add key="SMTP_HOST" value="smtp.your-domain.com" />
    <add key="SMTP_PORT" value="587" />
    <add key="SMTP_USER" value="your-email@domain.com" />
    <add key="SMTP_PASS" value="your-smtp-password" />
    <add key="SMTP_FROM" value="notifications@domain.com" />
    <add key="APP_URL" value="https://your-public-url.com" />
  </appSettings>
  
  <!-- Custom error pages disabled for debugging -->
  <system.web>
    <customErrors mode="Off" />
    <compilation debug="true" />
  </system.web>
  
</configuration>
```

### Important web.config Settings Explained

| Setting | Value | Purpose |
|---------|-------|---------|
| `nodeProcessCommandLine` | Full path to node.exe | Tell iisnode where Node.js is installed |
| `loggingEnabled` | true | Enable stdout/stderr capture to log files |
| `logDirectory` | iisnode | Folder where logs are written |
| `devErrorsEnabled` | true | Show detailed error pages (set to false in production) |
| `httpErrors errorMode` | Detailed | Show real HTTP error details, not generic pages |
| `customErrors mode` | Off | Disable ASP.NET custom error pages |

---

## 6. Folder Permissions

The IIS worker process needs read/write access to certain folders.

### 6.1 Find Your App Pool Identity

By default, the identity is `IIS AppPool\ProjectManagementPool`.

### 6.2 Set Permissions via PowerShell (Recommended)

Open PowerShell as Administrator:

```powershell
$appPath = "C:\inetpub\wwwroot\projectmanagement"
$appPoolIdentity = "IIS AppPool\ProjectManagementPool"

# Grant read & execute to entire app folder
icacls $appPath /grant "${appPoolIdentity}:(OI)(CI)RX" /T

# Grant modify (read/write) to uploads folder
icacls "$appPath\uploads" /grant "${appPoolIdentity}:(OI)(CI)M" /T

# Grant modify to logs folder
icacls "$appPath\logs" /grant "${appPoolIdentity}:(OI)(CI)M" /T

# Grant modify to iisnode folder (for iisnode logs)
icacls "$appPath\iisnode" /grant "${appPoolIdentity}:(OI)(CI)M" /T

# Verify permissions
icacls $appPath
icacls "$appPath\uploads"
icacls "$appPath\iisnode"
```

### 6.3 Set Permissions via Windows Explorer (Alternative)

1. Right-click `C:\inetpub\wwwroot\projectmanagement` → **Properties**
2. Go to **Security** tab → **Edit**
3. Click **Add** → Enter `IIS AppPool\ProjectManagementPool` → **Check Names** → **OK**
4. Select the new identity → Check **Read & Execute**
5. Click **OK**

Repeat for `uploads`, `logs`, and `iisnode` folders with **Modify** permission.

---

## 7. Environment Variables

### 7.1 Create .env File

Create `C:\inetpub\wwwroot\projectmanagement\.env`:

```env
# Database
DATABASE_URL=postgresql://username:password@hostname:5432/database_name

# Authentication
JWT_SECRET=your-32-character-minimum-secret-key
AUTH_MODE=LOCAL
ADMIN_EMAILS=admin@example.com,manager@example.com

# Server
# NOTE: PORT is NOT needed for IIS/iisnode deployment
# iisnode automatically provides PORT as a named pipe
# Only set PORT if running standalone (npm start)
# PORT=5000
NODE_ENV=production

# LDAP (only if AUTH_MODE=LDAP)
LDAP_URL=ldaps://your-ldap-server:636
LDAP_IP=192.168.43.25

# File Uploads
UPLOAD_DIR=uploads
MAX_FILE_SIZE=10485760

# Email Notifications
SMTP_HOST=smtp.your-domain.com
SMTP_PORT=587
SMTP_USER=your-email@domain.com
SMTP_PASS=your-smtp-password
SMTP_FROM=notifications@domain.com

# Application URL (for email links)
APP_URL=https://your-public-url.com
```

### 7.1.1 Important Note About PORT Under IIS

**When deploying to IIS/iisnode:**
- **Do NOT set PORT in .env** - iisnode automatically provides PORT as a named pipe string (e.g., `\\.\pipe\iisnode-...`)
- The application code handles both numeric ports (standalone) and named pipes (iisnode)
- Your web.config `<appSettings>` section should NOT include PORT

**When running standalone (npm start):**
- You can set `PORT=5000` in .env for standalone testing
- The application will parse it as a number and listen on that TCP port

### 7.2 Protect .env File

The web.config already blocks direct access to `.env`. Verify by trying to access:
`http://yoursite/.env` - should return 404 or access denied.

---

## 8. How to Enable Logs and Where to Find Them

### 8.1 IIS Request Logs

**Purpose**: Logs every HTTP request to your site.

**How to Enable**:
1. Open **IIS Manager**
2. Select your site: **Sites** → **ProjectManagement**
3. Double-click **Logging** in the center panel
4. Ensure **Enable logging** is checked
5. Settings:
   - **Format**: W3C (recommended)
   - **Directory**: `%SystemDrive%\inetpub\logs\LogFiles` (default)
   - **Log File Rollover**: Daily
6. Click **Apply** in right panel

**Log Location**: `C:\inetpub\logs\LogFiles\W3SVC{SiteId}\`

To find your Site ID:
```powershell
Get-IISSite | Select-Object Name, Id
```

**Log File Name Format**: `u_ex{YYMMDD}.log`

**View Recent Logs**:
```powershell
$siteId = 1  # Replace with your actual Site ID
Get-Content "C:\inetpub\logs\LogFiles\W3SVC$siteId\u_ex$(Get-Date -Format 'yyMMdd').log" -Tail 50
```

### 8.2 Application stdout/stderr Logs (iisnode)

**Purpose**: Captures console.log, console.error, and unhandled exceptions from Node.js.

**How to Enable**: Already enabled in web.config with `loggingEnabled="true"`

**Log Location**: `C:\inetpub\wwwroot\projectmanagement\iisnode\`

**Log File Format**: `{index}-{pid}-{counter}.txt`

**View Recent Logs**:
```powershell
# View most recent iisnode log
Get-ChildItem "C:\inetpub\wwwroot\projectmanagement\iisnode\*.txt" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 |
    ForEach-Object { Write-Host "File: $($_.FullName)"; Get-Content $_.FullName -Tail 100 }
```

**View All Logs**:
```powershell
Get-ChildItem "C:\inetpub\wwwroot\projectmanagement\iisnode\*.txt" |
    Sort-Object LastWriteTime -Descending |
    Format-Table Name, LastWriteTime, Length
```

### 8.3 Failed Request Tracing (FREB) Logs

**Purpose**: Detailed trace of failed requests showing exactly where the error occurred.

**How to Enable**:

1. **Enable the Feature** (one-time):
   - Open **IIS Manager**
   - Select your **Server** (not site)
   - Double-click **Modules**
   - Click **Configure Native Modules** in right panel
   - Verify **FailedRequestsTracingModule** is registered

2. **Enable for Your Site**:
   - Select **Sites** → **ProjectManagement**
   - In right panel under **Actions**, click **Failed Request Tracing...**
   - Check **Enable**
   - Directory: `%SystemDrive%\inetpub\logs\FailedReqLogFiles` (default)
   - Maximum trace files: 50
   - Click **OK**

3. **Create a Tracing Rule**:
   - Select **Sites** → **ProjectManagement**
   - Double-click **Failed Request Tracing Rules** in center panel
   - Click **Add...** in right panel
   - **What to trace**: Select **All content (*)** → **Next**
   - **Conditions**: Check **Status code(s)**: `400-599` → **Next**
   - **Trace providers**: Check all → **Verbosity**: Verbose → **Finish**

**Log Location**: `C:\inetpub\logs\FailedReqLogFiles\W3SVC{SiteId}\`

**How to View**:
1. Navigate to the folder in Windows Explorer
2. Double-click any `.xml` file
3. It opens in Internet Explorer/Edge with a formatted view
4. Look at the **Compact View** tab for a summary
5. Look at **Request Details** for full trace

### 8.4 Windows Event Viewer Logs

**Purpose**: Windows-level events for IIS, .NET, and system errors.

**How to Access**:
1. Press `Win + R` → type `eventvwr.msc` → Enter
2. Or: Start Menu → Search "Event Viewer"

**What to Check**:

| Log Path | What It Shows |
|----------|---------------|
| **Windows Logs → Application** | Application errors, iisnode errors, .NET errors |
| **Windows Logs → System** | IIS service start/stop, system errors |
| **Applications and Services Logs → Microsoft → Windows → IIS-Configuration** | IIS config errors |

**Filter for IIS/Node Errors**:
1. In Event Viewer, select **Windows Logs → Application**
2. Click **Filter Current Log** in right panel
3. Event sources to check:
   - `IIS`
   - `IIS-W3SVC-WP`
   - `Microsoft-Windows-IIS`
   - `ASP.NET 4.0`
   - `iisnode`
   - `.NET Runtime`
   - `Application Error`

**PowerShell Query**:
```powershell
# Get recent IIS-related errors
Get-WinEvent -LogName Application -MaxEvents 50 |
    Where-Object { $_.ProviderName -match 'IIS|iisnode|ASP\.NET|\.NET' -and $_.LevelDisplayName -eq 'Error' } |
    Format-Table TimeCreated, ProviderName, Message -Wrap
```

---

## 9. How to See Real Error Messages

By default, IIS shows a generic "500 Internal Server Error" page. Here's how to see the actual error:

### 9.1 Enable Detailed Errors in web.config

Already included in Section 5, but verify these settings exist:

```xml
<!-- In <system.webServer> section -->
<httpErrors errorMode="Detailed" existingResponse="PassThrough" />

<!-- Add <system.web> section -->
<system.web>
  <customErrors mode="Off" />
  <compilation debug="true" />
</system.web>
```

### 9.2 Enable iisnode Developer Errors

In web.config `<iisnode>` element:
```xml
devErrorsEnabled="true"
```

### 9.3 Test Error Display

After making changes:
1. Run `iisreset` from Command Prompt (Admin)
2. Browse to your site
3. You should now see detailed error messages instead of generic 500

### 9.4 Disable in Production

Once debugging is complete, set:
```xml
<httpErrors errorMode="DetailedLocalOnly" existingResponse="Auto" />
<iisnode devErrorsEnabled="false" />
<system.web>
  <customErrors mode="RemoteOnly" />
  <compilation debug="false" />
</system.web>
```

---

## 10. Common Causes of HTTP 500 in IIS

Use this checklist to diagnose HTTP 500 errors:

### ✅ Checklist

| # | Check This | How to Verify | Solution |
|---|------------|---------------|----------|
| 1 | **Node.js not installed or not in PATH** | Run `node --version` in cmd | Install Node.js, add to PATH |
| 2 | **iisnode not installed** | IIS Manager → Modules → look for "iisnode" | Install iisnode |
| 3 | **Wrong Node.js path in web.config** | Check `nodeProcessCommandLine` path | Update path to actual node.exe location |
| 4 | **App Pool set to .NET CLR instead of "No Managed Code"** | IIS Manager → App Pools → select pool → Basic Settings | Change to "No Managed Code" |
| 5 | **App Pool identity lacks folder permission** | Check iisnode folder for log files | Run permission commands from Section 6 |
| 6 | **web.config syntax error** | IIS Manager → site → double-click any feature | Fix XML errors shown |
| 7 | **Missing node_modules** | Check if folder exists and has content | Run `npm install` in app folder |
| 8 | **Entry point file missing** | Check if `dist/index.cjs` exists | Run build or verify path in web.config |
| 9 | **PORT parsing error (NaN)** | Check iisnode logs for "ERR_SOCKET_BAD_PORT" | Ensure code handles iisnode's named pipe PORT correctly |
| 10 | **Missing .env file** | Check if file exists in app root | Create .env with required variables |
| 11 | **Invalid DATABASE_URL** | Check .env, test PostgreSQL connection | Fix connection string, ensure DB is accessible |
| 12 | **URL Rewrite module not installed** | IIS Manager → site → look for "URL Rewrite" | Install URL Rewrite module |

### How to Check for web.config Errors

1. Open IIS Manager
2. Select your site
3. Double-click any feature (like "Default Document")
4. If there's a web.config error, you'll see a yellow error page with details

Or use PowerShell:
```powershell
# Validate XML syntax
[xml](Get-Content "C:\inetpub\wwwroot\projectmanagement\web.config")
```
If it throws an error, there's a syntax problem.

---

## 11. If You Still Get 500 - Diagnostic Flow

Follow this exact sequence:

### Step 1: Check if Node.js Works Directly

```cmd
cd C:\inetpub\wwwroot\projectmanagement
node dist/index.cjs
```

- **If it fails here**: The problem is your Node.js app, not IIS
- Check the error message, fix the issue
- Common: missing modules, wrong paths, database connection

### Step 2: Check iisnode Logs

```powershell
Get-ChildItem "C:\inetpub\wwwroot\projectmanagement\iisnode\*.txt" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 |
    Get-Content
```

- **If empty**: iisnode isn't being triggered, check handler mapping
- **If has errors**: Read the error, it tells you exactly what's wrong

### Step 3: Check Windows Event Viewer

```powershell
Get-WinEvent -LogName Application -MaxEvents 20 |
    Where-Object { $_.LevelDisplayName -eq 'Error' } |
    Select-Object TimeCreated, ProviderName, Message |
    Format-List
```

### Step 4: Check Failed Request Tracing

1. Open `C:\inetpub\logs\FailedReqLogFiles\W3SVC{SiteId}\`
2. Open the most recent `.xml` file in a browser
3. Look at the **Errors & Warnings** section

### Step 5: Verify Configuration Step by Step

```powershell
# 1. Is Node.js installed?
node --version

# 2. Can Node run the app directly?
cd C:\inetpub\wwwroot\projectmanagement
node -e "require('./dist/index.cjs')"

# 3. Does the entry point exist?
Test-Path "C:\inetpub\wwwroot\projectmanagement\dist\index.cjs"

# 4. Are modules installed?
Test-Path "C:\inetpub\wwwroot\projectmanagement\node_modules"

# 5. Does .env exist?
Test-Path "C:\inetpub\wwwroot\projectmanagement\.env"

# 6. Can IIS write to iisnode folder?
$testFile = "C:\inetpub\wwwroot\projectmanagement\iisnode\test.txt"
"test" | Out-File $testFile -ErrorAction Stop
Remove-Item $testFile
Write-Host "Permission OK"

# 7. Is the site running?
Get-IISSite -Name "ProjectManagement"

# 8. What's listening on the port?
netstat -ano | findstr :80
```

### Step 6: Enable Maximum Logging Temporarily

Update web.config:
```xml
<iisnode
    loggingEnabled="true"
    devErrorsEnabled="true"
    debuggingEnabled="true"
    logDirectory="iisnode"
/>
<httpErrors errorMode="Detailed" />
```

Then restart:
```cmd
iisreset
```

Try accessing the site and immediately check logs.

### Step 7: Test with Minimal Configuration

Create a test file `C:\inetpub\wwwroot\projectmanagement\test.js`:
```javascript
const http = require('http');
const portEnv = process.env.PORT;
const server = http.createServer((req, res) => {
    res.writeHead(200, {'Content-Type': 'text/plain'});
    res.end('iisnode is working!');
});

// Handle PORT correctly (numeric or named pipe)
if (!portEnv || /^\d+$/.test(portEnv)) {
    server.listen(portEnv || 5000);
} else {
    server.listen(portEnv); // Named pipe for iisnode
}
```

Update web.config handler temporarily:
```xml
<add name="iisnode" path="test.js" verb="*" modules="iisnode" />
```

If this works, the problem is in your application code, not IIS/iisnode.

---

## 12. LDAPS Configuration

### Why LDAPS Works Automatically on Windows

When `AUTH_MODE=LDAP`, the application connects to your LDAP server over SSL/TLS (port 636). On Windows:

1. **Windows Certificate Store**: Windows maintains a centralized trusted certificate store
2. **Automatic Trust**: If your LDAP server's SSL certificate is issued by a CA that Windows trusts (enterprise CA, public CA), it works automatically
3. **No Code Changes**: The Node.js TLS stack uses Windows SChannel, which checks the Windows cert store

### If LDAPS Fails

**Check connectivity**:
```powershell
Test-NetConnection -ComputerName "your-ldap-server" -Port 636
```

**Check certificate trust**:
```powershell
# View the LDAP server's certificate
$tcpClient = New-Object Net.Sockets.TcpClient("your-ldap-server", 636)
$sslStream = New-Object Net.Security.SslStream($tcpClient.GetStream(), $false, { $true })
$sslStream.AuthenticateAsClient("your-ldap-server")
$cert = $sslStream.RemoteCertificate
Write-Host "Subject: $($cert.Subject)"
Write-Host "Issuer: $($cert.Issuer)"
Write-Host "Valid: $($cert.GetExpirationDateString())"
$tcpClient.Close()
```

**Import CA certificate if needed**:
```powershell
# Import CA cert to Local Machine Trusted Root
Import-Certificate -FilePath "C:\path\to\ca-certificate.cer" -CertStoreLocation Cert:\LocalMachine\Root
```

---

## 13. Validation Checklist

After deployment, verify each component:

### Application Startup
- [ ] Site shows login page (not 500 error)
- [ ] No errors in iisnode logs
- [ ] No errors in Windows Event Viewer

### Database Connectivity
- [ ] Can log in with valid credentials
- [ ] Dashboard loads with data
- [ ] Can create/edit/delete records

### LDAP Authentication (if enabled)
- [ ] Can log in with LDAP credentials
- [ ] Invalid credentials show proper error

### File Uploads
- [ ] Can upload file attachment
- [ ] File appears in `uploads` folder
- [ ] Can download uploaded file

### Email Notifications
- [ ] Watch a task
- [ ] Trigger a task update
- [ ] Email received (check spam)

---

## Quick Reference Commands

```powershell
# Restart IIS completely
iisreset

# Restart just your site
Stop-IISSite -Name "ProjectManagement" -Confirm:$false
Start-IISSite -Name "ProjectManagement"

# Recycle app pool (graceful restart)
Restart-WebAppPool -Name "ProjectManagementPool"

# View site status
Get-IISSite | Format-Table Name, Id, State

# View recent iisnode errors
Get-ChildItem "C:\inetpub\wwwroot\projectmanagement\iisnode\*.txt" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 |
    Get-Content -Tail 50

# View recent IIS logs
$siteId = (Get-IISSite -Name "ProjectManagement").Id
Get-Content "C:\inetpub\logs\LogFiles\W3SVC$siteId\u_ex$(Get-Date -Format 'yyMMdd').log" -Tail 20

# Check what's using a port
netstat -ano | findstr :80

# Kill process by PID
taskkill /PID <pid> /F

# Check Node.js processes
Get-Process node

# Test database connectivity
Test-NetConnection -ComputerName "db-host" -Port 5432
```

---


---

## 14. Deploying Updates (Incremental)

Once the initial deployment is complete, you will often need to push smaller updates. You do **not** need to redo the entire installation process.

### Step 1: Run the Build (Locally)
1.  Run `npm run build` locally.
2.  This generates a fresh `dist/` folder.

### Step 2: Stop the IIS Site
You must stop the site before you can overwrite the files, or IIS will throw a "File in use" error.

### Step 3: Replace the Dist Folder
1.  Delete the old `dist/` folder on the production server.
2.  Copy your new local `dist/` folder to the server.

### Step 4: Database Logic Refinement
If you've modified `shared/schema.ts`, run `npm run db:push` from the remote server's project directory after stopping the site.

### Step 5: Start the Site
Restart the site in IIS Manager.

---

## 15. Remote Deployment & Access

### 15.1 Secure Connection (RDP vs. VPN)
-   **VPN**: Connect to your organization's VPN before accessing the remote server via RDP (Remote Desktop Protocol).
-   **RDP Port**: Ensure port 3389 is closed to the public internet and only reachable via VPN.

### 15.2 File Transfer Methods
-   **RDP Copy/Paste**: Simplest for small updates (Copy a folder locally, paste into RDP window).
-   **Shared Drive**: Map a local drive in RDP properties before connecting.
-   **External Tools**: Use **WinSCP** or **FileZilla** if the server has an SFTP listener.

### 15.3 Firewall Configuration
-   **Port 80/443**: Must be open in Windows Firewall for public/internal access to the site.
-   **Database Port (5432)**: Must be open *only* to the application server if PostgreSQL is on a separate machine.

### 15.4 Remote Monitoring
-   Check logs remotely using PowerShell (as described in Section 8).
-   Use **Windows Performance Monitor** to track CPU/RAM usage of Node.js processes.

---

*Document Version: 2.1*  
*Last Updated: March 2026*
