# Windows IIS Deployment Guide

## Project Management Application - IIS Deployment Documentation

---

## 1. Project Overview

### Application Type
This is a **full-stack web application** consisting of:
- **Backend**: Node.js Express.js API server with TypeScript
- **Frontend**: React SPA (Single Page Application) built with Vite
- **Database**: PostgreSQL

### IIS Hosting Model
IIS will act as a **reverse proxy** to the Node.js application:
- IIS receives all incoming HTTP/HTTPS requests
- Requests are forwarded to the Node.js process running on a configured port
- Node.js handles the application logic and responds through IIS
- Static assets can optionally be served directly by IIS for better performance

### Why IIS?
- Native integration with Windows Server infrastructure
- Leverages Windows certificate store for LDAPS
- Enterprise-grade security and logging
- Familiar management interface for Windows administrators
- Seamless integration with Active Directory and Windows authentication

---

## 2. Configuration File Documentation

### Configuration File Location
Create a single `.env` file in the application root directory containing all runtime settings.

### Configuration Reference

```env
# Database Configuration
DATABASE_URL=postgresql://username:password@hostname:5432/database_name

# Authentication
JWT_SECRET=your-secure-random-string-minimum-32-characters
AUTH_MODE=LOCAL

# Server Settings
PORT=5566
NODE_ENV=production

# LDAP Configuration (if AUTH_MODE=LDAP)
LDAP_URL=ldaps://your-ldap-server:636

# File Upload Settings
UPLOAD_DIR=uploads
MAX_FILE_SIZE=10485760

# SMTP Email Configuration
SMTP_HOST=smtp.your-domain.com
SMTP_PORT=587
SMTP_USER=notifications@your-domain.com
SMTP_PASS=your-smtp-password
SMTP_FROM=notifications@your-domain.com

# Application URL (used in email notification links)
APP_URL=https://your-app-domain.com
```

### Configuration Details

| Variable | Type | Environment-Specific | Secret | Default | Description |
|----------|------|---------------------|--------|---------|-------------|
| `DATABASE_URL` | String | Yes | Yes | None | PostgreSQL connection string |
| `JWT_SECRET` | String | Yes | Yes | None | Secret key for JWT token signing (min 32 chars) |
| `AUTH_MODE` | String | Yes | No | `LOCAL` | Authentication mode: `LOCAL` or `LDAP` |
| `PORT` | Number | Yes | No | `5000` | Port the Node.js server listens on |
| `NODE_ENV` | String | Yes | No | `development` | Set to `production` for deployment |
| `LDAP_URL` | String | Yes | No | None | LDAP server URL (required if AUTH_MODE=LDAP) |
| `UPLOAD_DIR` | String | No | No | `uploads` | Directory for file uploads |
| `MAX_FILE_SIZE` | Number | No | No | `10485760` | Maximum upload size in bytes (10MB) |
| `SMTP_HOST` | String | Yes | No | None | SMTP server hostname |
| `SMTP_PORT` | Number | No | No | `587` | SMTP server port |
| `SMTP_USER` | String | Yes | Yes | None | SMTP authentication username |
| `SMTP_PASS` | String | Yes | Yes | None | SMTP authentication password |
| `SMTP_FROM` | String | Yes | No | `SMTP_USER` | From address for emails |
| `APP_URL` | String | Yes | No | `http://localhost:5000` | Public URL of the application |

### Overriding Values in IIS

Environment variables can be set in IIS using one of these methods:

**Method 1: web.config (Recommended)**
```xml
<configuration>
  <system.webServer>
    <aspNetCore>
      <environmentVariables>
        <environmentVariable name="NODE_ENV" value="production" />
        <environmentVariable name="PORT" value="5566" />
      </environmentVariables>
    </aspNetCore>
  </system.webServer>
</configuration>
```

**Method 2: IIS Manager**
1. Select your site in IIS Manager
2. Double-click "Configuration Editor"
3. Navigate to system.webServer/aspNetCore/environmentVariables
4. Add variables as needed

**Method 3: System Environment Variables**
1. Open System Properties > Advanced > Environment Variables
2. Add variables under System Variables
3. Restart IIS for changes to take effect

---

## 3. IIS Prerequisites

### Windows Server Roles and Features

Enable the following via Server Manager or PowerShell:

```powershell
# Web Server (IIS) with required features
Install-WindowsFeature -Name Web-Server -IncludeManagementTools
Install-WindowsFeature -Name Web-WebSockets
Install-WindowsFeature -Name Web-Mgmt-Console
```

### Required Runtime Installations

| Component | Version | Download |
|-----------|---------|----------|
| Node.js | 18.x LTS or higher | https://nodejs.org |
| iisnode | Latest | https://github.com/azure/iisnode/releases |
| URL Rewrite Module | 2.1+ | https://www.iis.net/downloads/microsoft/url-rewrite |
| Application Request Routing (ARR) | 3.0+ | https://www.iis.net/downloads/microsoft/application-request-routing |

### Installation Steps

1. **Install Node.js**
   - Download and run the Windows installer
   - Verify installation: `node --version` and `npm --version`

2. **Install iisnode**
   - Download the x64 installer from GitHub releases
   - Run the installer with administrative privileges

3. **Install URL Rewrite Module**
   - Download from IIS website
   - Run the Web Platform Installer or MSI

4. **Enable ARR Proxy**
   ```powershell
   # Enable proxy in ARR
   %windir%\system32\inetsrv\appcmd.exe set config -section:system.webServer/proxy -enabled:true -commit:apphost
   ```

### Required Windows Permissions

| Path | Identity | Permissions |
|------|----------|-------------|
| Application folder | `IIS_IUSRS` | Read & Execute |
| `uploads` folder | `IIS_IUSRS` | Read, Write, Modify |
| `logs` folder | `IIS_IUSRS` | Read, Write, Modify |
| `.env` file | `IIS_IUSRS` | Read |

Set permissions via PowerShell:
```powershell
$appPath = "C:\inetpub\wwwroot\projectmanagement"
$uploadPath = "$appPath\uploads"

# Grant IIS_IUSRS permissions
icacls $appPath /grant "IIS_IUSRS:(OI)(CI)RX"
icacls $uploadPath /grant "IIS_IUSRS:(OI)(CI)M"
```

---

## 4. Deployment Steps

### Step 1: Prepare the Windows Server

1. Ensure all prerequisites from Section 3 are installed
2. Verify Node.js is accessible from command line
3. Confirm PostgreSQL server is reachable from this machine
4. Test LDAP connectivity (if using LDAP authentication)

### Step 2: Prepare Application Files

1. On your development machine, build the production bundle:
   ```bash
   npm install
   npm run build
   ```

2. Copy the following to the server:
   - `dist/` folder (compiled backend and frontend)
   - `package.json`
   - `package-lock.json`
   - `drizzle/` folder (database migrations)
   - `uploads/` folder (create if not exists)

3. Create the target directory on the server:
   ```powershell
   New-Item -Path "C:\inetpub\wwwroot\projectmanagement" -ItemType Directory
   ```

4. Copy files to `C:\inetpub\wwwroot\projectmanagement`

### Step 3: Install Production Dependencies

On the server, navigate to the application folder and run:
```powershell
cd C:\inetpub\wwwroot\projectmanagement
npm install --production
```

### Step 4: Configure the Application

1. Create the `.env` file in the application root:
   ```powershell
   New-Item -Path "C:\inetpub\wwwroot\projectmanagement\.env" -ItemType File
   ```

2. Edit the `.env` file with production values (see Section 2)

3. Run database migrations:
   ```powershell
   npm run db:push
   ```

### Step 5: Create web.config

Create `web.config` in the application root:

```xml
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <system.webServer>
    <handlers>
      <add name="iisnode" path="dist/index.js" verb="*" modules="iisnode" />
    </handlers>

    <rewrite>
      <rules>
        <rule name="NodeJS" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
          </conditions>
          <action type="Rewrite" url="dist/index.js" />
        </rule>
      </rules>
    </rewrite>

    <iisnode
      nodeProcessCommandLine="&quot;C:\Program Files\nodejs\node.exe&quot;"
      watchedFiles="web.config;*.js"
      loggingEnabled="true"
      logDirectory="iisnode"
    />

    <security>
      <requestFiltering>
        <requestLimits maxAllowedContentLength="10485760" />
      </requestFiltering>
    </security>
  </system.webServer>
</configuration>
```

### Step 6: Configure IIS Site

1. Open **IIS Manager**

2. Right-click **Sites** > **Add Website**
   - Site name: `ProjectManagement`
   - Physical path: `C:\inetpub\wwwroot\projectmanagement`
   - Binding: Choose port (e.g., 80 or 443 for HTTPS)

3. Configure Application Pool:
   - Select the application pool created for your site
   - Set **.NET CLR Version** to "No Managed Code"
   - Set **Identity** to a service account with appropriate permissions

4. For HTTPS (recommended):
   - Add HTTPS binding (port 443)
   - Select or import SSL certificate
   - Enable "Require SSL" in SSL Settings

### Step 7: Configure Environment Variables in IIS

Using IIS Manager:
1. Select your site
2. Open **Configuration Editor**
3. Navigate to `system.webServer/iisnode`
4. Set `promoteServerVars` to include required variables

Or add to `web.config`:
```xml
<iisnode promoteServerVars="HTTPS,HTTP_HOST" />
```

### Step 8: Start the Application

1. In IIS Manager, select your site
2. Click **Start** in the Actions panel
3. Browse to your configured URL to verify

### Step 9: Configure Application Auto-Start

1. In IIS Manager, select Application Pools
2. Right-click your app pool > Advanced Settings
3. Set **Start Mode** to "AlwaysRunning"
4. Set **Idle Time-out** to 0 (disable)

---

## 5. LDAPS Behavior on Windows/IIS

### Why LDAPS Works Automatically

When deploying on Windows Server with IIS, LDAPS (LDAP over SSL/TLS) works seamlessly because:

1. **Windows Certificate Trust Store**: Windows maintains a centralized certificate store that all applications can use. When the LDAP server's certificate is issued by a trusted Certificate Authority (CA), Windows automatically trusts it.

2. **Active Directory Integration**: In domain-joined environments, the domain's CA certificates are automatically distributed via Group Policy and added to the trusted root store.

3. **Native TLS Implementation**: Node.js on Windows uses the Windows Secure Channel (SChannel) for TLS, which automatically leverages the Windows certificate store.

### How Certificate Trust Works

```
┌─────────────────────────────────────────────────────────────┐
│                    Windows Server                            │
│  ┌─────────────────────────────────────────────────────┐    │
│  │           Windows Certificate Store                  │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  │    │
│  │  │ Root CAs    │  │ Intermediate│  │ Personal    │  │    │
│  │  │ (Trusted)   │  │ CAs         │  │ Certs       │  │    │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  │    │
│  └─────────────────────────────────────────────────────┘    │
│                           ▲                                  │
│                           │ Automatic Trust Lookup           │
│  ┌─────────────────────────────────────────────────────┐    │
│  │              Node.js Application                     │    │
│  │         (uses Windows SChannel for TLS)              │    │
│  └─────────────────────────────────────────────────────┘    │
│                           │                                  │
│                           ▼                                  │
│                    LDAPS Connection                          │
│                    (ldaps://server:636)                      │
└─────────────────────────────────────────────────────────────┘
```

### No Custom Certificate Handling Required

Unlike Linux deployments where you might need to:
- Export certificates manually
- Configure `NODE_EXTRA_CA_CERTS`
- Set `rejectUnauthorized: false` (insecure)

On Windows/IIS:
- Certificates trusted by Windows are automatically available
- The application code requires no certificate configuration
- Standard TLS verification is enforced securely

### Ensuring LDAPS Certificate Trust

If the LDAPS connection fails, verify the certificate is trusted:

1. **Check if CA is trusted**:
   ```powershell
   # View trusted root CAs
   Get-ChildItem Cert:\LocalMachine\Root
   ```

2. **Import CA certificate if needed**:
   ```powershell
   Import-Certificate -FilePath "ca-cert.cer" -CertStoreLocation Cert:\LocalMachine\Root
   ```

3. **Test LDAPS connectivity**:
   ```powershell
   Test-NetConnection -ComputerName "ldap-server" -Port 636
   ```

---

## 6. Validation & Troubleshooting

### Deployment Validation Checklist

#### Application Startup
- [ ] Site starts without errors in IIS
- [ ] Browse to application URL shows login page
- [ ] Check iisnode logs for startup errors: `C:\inetpub\wwwroot\projectmanagement\iisnode\`
- [ ] Verify Node.js process is running: `tasklist | findstr node`

#### Database Connectivity
- [ ] Application can query the database
- [ ] Login with valid credentials succeeds
- [ ] Data appears on dashboard after login
- [ ] Test: Create a new bank/project/task

#### LDAPS Authentication (if AUTH_MODE=LDAP)
- [ ] Login with LDAP credentials works
- [ ] Failed login shows appropriate error
- [ ] Test from server: `Test-NetConnection -ComputerName "ldap-server" -Port 636`
- [ ] Verify certificate trust in Windows cert store

#### SMTP Email Sending
- [ ] Watch a task and trigger an update
- [ ] Check server logs for email queue processing
- [ ] Verify email received (check spam folder)
- [ ] Test: `Test-NetConnection -ComputerName "smtp-server" -Port 587`

#### File Upload Behavior
- [ ] Upload a file attachment to a task
- [ ] Verify file appears in `uploads` directory
- [ ] Download the uploaded file
- [ ] Test maximum file size enforcement

### Common Troubleshooting

#### Issue: 500 Internal Server Error

**Check iisnode logs:**
```powershell
Get-Content "C:\inetpub\wwwroot\projectmanagement\iisnode\*.txt" -Tail 50
```

**Common causes:**
- Missing `.env` file or invalid configuration
- Node.js not installed or not in PATH
- Missing npm dependencies (run `npm install`)

#### Issue: Application Won't Start

**Verify Node.js installation:**
```powershell
node --version
npm --version
```

**Check web.config syntax:**
```powershell
# Validate XML
[xml](Get-Content "C:\inetpub\wwwroot\projectmanagement\web.config")
```

**Check IIS site status:**
```powershell
Get-IISSite -Name "ProjectManagement"
```

#### Issue: Database Connection Failed

**Test PostgreSQL connectivity:**
```powershell
Test-NetConnection -ComputerName "db-hostname" -Port 5432
```

**Verify connection string format:**
- Ensure special characters in password are URL-encoded
- Example: `@` becomes `%40`

#### Issue: LDAPS Connection Failed

**Test port connectivity:**
```powershell
Test-NetConnection -ComputerName "ldap-server" -Port 636
```

**Verify certificate trust:**
```powershell
# Check if LDAP server cert is trusted
$tcpClient = New-Object Net.Sockets.TcpClient("ldap-server", 636)
$sslStream = New-Object Net.Security.SslStream($tcpClient.GetStream())
$sslStream.AuthenticateAsClient("ldap-server")
$sslStream.RemoteCertificate
```

#### Issue: File Uploads Fail

**Check folder permissions:**
```powershell
icacls "C:\inetpub\wwwroot\projectmanagement\uploads"
```

**Check IIS request size limit:**
- Verify `maxAllowedContentLength` in web.config
- Check `MAX_FILE_SIZE` in `.env`

#### Issue: Emails Not Sending

**Check application logs for SMTP errors**

**Test SMTP connectivity:**
```powershell
Test-NetConnection -ComputerName "smtp-server" -Port 587
```

**Verify SMTP credentials:**
- Ensure SMTP_USER and SMTP_PASS are correct
- Some servers require app-specific passwords

### IIS-Specific Tips

1. **Enable Failed Request Tracing** for detailed error information
2. **Check Windows Event Viewer** for application errors
3. **Use IIS Manager > Failed Request Tracing** for HTTP errors
4. **Monitor Application Pool health** - recycle if memory usage is high
5. **Set appropriate log rotation** to prevent disk space issues

### Log Locations

| Log Type | Location |
|----------|----------|
| iisnode logs | `C:\inetpub\wwwroot\projectmanagement\iisnode\` |
| IIS logs | `C:\inetpub\logs\LogFiles\W3SVC{SiteId}\` |
| Windows Events | Event Viewer > Windows Logs > Application |
| Application logs | Console output captured by iisnode |

---

## Appendix: Quick Reference Commands

```powershell
# Restart IIS
iisreset

# Restart specific site
Stop-IISSite -Name "ProjectManagement" -Confirm:$false
Start-IISSite -Name "ProjectManagement"

# Recycle application pool
Restart-WebAppPool -Name "ProjectManagement"

# View running Node processes
Get-Process node

# Check port usage
netstat -ano | findstr :5566

# View iisnode logs
Get-ChildItem "C:\inetpub\wwwroot\projectmanagement\iisnode\*.txt" | 
    Sort-Object LastWriteTime -Descending | 
    Select-Object -First 1 | 
    Get-Content -Tail 100
```

---

*Document Version: 1.0*
*Last Updated: January 2026*
