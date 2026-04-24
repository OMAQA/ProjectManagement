
import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api, errorSchemas } from "@shared/routes";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { insertUserSchema, insertAuditLogSchema } from "@shared/schema";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import multer from "multer";
import path from "path";
import fs from "fs";
import { logger } from "./logger";
import ExcelJS from "exceljs";
import ldapjs from "ldapjs";
import { notifyWatchers, notifyAssignee } from "./email-service";

declare module "express-serve-static-core" {
  interface Request {
    user?: { userId: number; email: string; name: string };
  }
}

const scryptAsync = promisify(scrypt);
const JWT_SECRET = process.env.JWT_SECRET || "super_secret_jwt_key_123";

// File upload configuration
const ALLOWED_FILE_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/octet-stream' // Some browsers/clients send this for unknown types
];
const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg', '.webp'];

// Configurable upload settings via environment variables
const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE || '10485760', 10); // Default: 10MB (10 * 1024 * 1024)
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');

// Use absolute path if provided, otherwise relative to process.cwd()
const uploadDir = path.isAbsolute(UPLOAD_DIR) ? UPLOAD_DIR : path.join(process.cwd(), UPLOAD_DIR);

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const multerStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const upload = multer({
  storage: multerStorage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isAllowedMime = ALLOWED_FILE_TYPES.includes(file.mimetype);
    const isAllowedExt = ALLOWED_EXTENSIONS.includes(ext);
    
    if (isAllowedMime || isAllowedExt) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Allowed: PDF, Word, Excel, PNG, JPG, JPEG, WEBP'));
    }
  }
});

// Helper for Hashing
async function hashPassword(password: string) {
  const start = Date.now();
  logger.functionEntry('AUTH', 'hashPassword', { passwordLength: password.length });
  try {
    const salt = randomBytes(16).toString("hex");
    const buf = (await scryptAsync(password, salt, 64)) as Buffer;
    const result = `${buf.toString("hex")}.${salt}`;
    logger.functionExit('AUTH', 'hashPassword', true, Date.now() - start);
    return result;
  } catch (error) {
    logger.functionExit('AUTH', 'hashPassword', false, Date.now() - start, error);
    throw error;
  }
}

async function verifyPassword(password: string, stored: string) {
  const start = Date.now();
  logger.functionEntry('AUTH', 'verifyPassword', { passwordLength: password.length, storedLength: stored.length });
  try {
    const [hashed, salt] = stored.split(".");
    const buf = (await scryptAsync(password, salt, 64)) as Buffer;
    const result = timingSafeEqual(Buffer.from(hashed, "hex"), buf);
    logger.functionExit('AUTH', 'verifyPassword', result, Date.now() - start, { isValid: result });
    return result;
  } catch (error) {
    logger.functionExit('AUTH', 'verifyPassword', false, Date.now() - start, error);
    throw error;
  }
}

function deriveFullNameFromEmail(email: string): string {
  const localPart = email.split('@')[0];
  const parts = localPart.split(/[._-]/);
  const titleCaseParts = parts.map(part => {
    if (part.length === 0) return '';
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  }).filter(part => part.length > 0);
  return titleCaseParts.join(' ');
}

async function authenticateLDAP(email: string, password: string): Promise<{ success: boolean; isConnectionError: boolean }> {
  const start = Date.now();
  const context = { email };
  logger.functionEntry('AUTH', 'authenticateLDAP', { email }, context);

  const LDAP_URL = process.env.LDAP_URL || `ldaps://${process.env.LDAP_IP || '192.168.43.25'}:636`;
  
  // if (!LDAP_URL.startsWith('ldaps://')) {
  //   logger.functionExit('AUTH', 'authenticateLDAP', false, Date.now() - start, 
  //     { error: 'LDAP_URL must use ldaps:// protocol' }, context);
  //   return { success: false, isConnectionError: true };
  // }

  return new Promise((resolve) => {
    const client = ldapjs.createClient({
      url: LDAP_URL,
      timeout: 10000,
      connectTimeout: 5000,
      tlsOptions: { rejectUnauthorized: false },
    });

    let isResolved = false;

    const cleanup = (success: boolean, isConnectionError: boolean, error?: any) => {
      if (isResolved) return;
      isResolved = true;
      try {
        client.destroy();
      } catch (e) {
        // Ignore cleanup errors
      }
      if (error) {
        logger.functionExit('AUTH', 'authenticateLDAP', false, Date.now() - start, 
          { error: error.message || String(error), isConnectionError }, context);
      } else {
        logger.functionExit('AUTH', 'authenticateLDAP', success, Date.now() - start, 
          { success, isConnectionError }, context);
      }
      resolve({ success, isConnectionError });
    };

    client.on('error', (err: any) => {
      cleanup(false, true, new Error(`LDAP connection failed: ${err.message}`));
    });

    client.on('connect', () => {
      const dn = email;
      
      client.bind(dn, password, (err) => {
        if (err) {
          const isConnectionError = err.message?.includes('timeout') || err.message?.includes('ECONNREFUSED') || err.message?.includes('ETIMEDOUT');
          cleanup(false, isConnectionError, err);
        } else {
          cleanup(true, false);
        }
      });
    });

    setTimeout(() => {
      cleanup(false, true, new Error('LDAP connection timeout'));
    }, 10000);
  });
}

function validateTaskDates(dates: { appReceivedDate?: string | null; startDate?: string | null; dueDate?: string | null; releaseDate?: string | null }): void {
  const appReceived = dates.appReceivedDate ? new Date(dates.appReceivedDate) : null;
  const start = dates.startDate ? new Date(dates.startDate) : null;
  const due = dates.dueDate ? new Date(dates.dueDate) : null;
  const release = dates.releaseDate ? new Date(dates.releaseDate) : null;

  if (appReceived && start && appReceived > start) {
    throw new Error("App Received Date cannot be later than Start Date");
  }
  if (start && due && start > due) {
    throw new Error("Start Date cannot be later than Due Date");
  }
  if (due && release && due > release) {
    throw new Error("Due Date cannot be later than Release Date");
  }
}

// --- PERMISSION SYSTEM ---
export function isAdmin(email: string | undefined | null): boolean {
  if (!email) return false;
  const adminEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(e => e.length > 0);
  return adminEmails.includes(email.toLowerCase());
}

export const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
  if (!req.user || !isAdmin(req.user.email)) {
    return res.status(403).json({ message: 'Admin access required' });
  }
  next();
};

// Middleware for JWT verification
const authenticateToken = (req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  const context = { requestId: req.requestId };
  logger.functionEntry('AUTH', 'authenticateToken', { hasAuthHeader: !!req.headers['authorization'] }, context);
  
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    logger.functionExit('AUTH', 'authenticateToken', false, Date.now() - start, 
      { error: 'No token provided' }, context);
    return res.status(401).json({ message: "No token provided" });
  }

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) {
      logger.functionExit('AUTH', 'authenticateToken', false, Date.now() - start, 
        { error: 'Invalid token', tokenError: err.message }, context);
      return res.status(403).json({ message: "Invalid token" });
    }
    // @ts-ignore
    req.user = user;
    logger.functionExit('AUTH', 'authenticateToken', true, Date.now() - start, 
      { userId: user?.userId, email: user?.email }, context);
    next();
  });
};

// Helper for audit logging
async function logAudit(entityType: string, entityId: number, fieldName: string, oldValue: any, newValue: any, changedBy: string) {
  const start = Date.now();
  logger.functionEntry('AUDIT', 'logAudit', { entityType, entityId, fieldName, changedBy });
  try {
    await storage.createAuditLog({
      entityType,
      entityId,
      fieldName,
      oldValue: String(oldValue),
      newValue: String(newValue),
      changedBy
    });
    logger.functionExit('AUDIT', 'logAudit', true, Date.now() - start);
  } catch (e) {
    logger.functionExit('AUDIT', 'logAudit', false, Date.now() - start, e, 
      { entityType, entityId, fieldName });
  }
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // ==========================================
  // AUTH ROUTES
  // ==========================================
  
  // Config
  app.get(api.auth.config.path, (req, res) => {
    const context = { requestId: req.requestId };
    logger.info('API', 'auth.config', 'REQUEST', 'Get auth config', {}, context);
    const mode = process.env.AUTH_MODE === 'LDAP' ? 'LDAP' : 'LOCAL';
    logger.info('API', 'auth.config', 'SUCCESS', 'Auth config retrieved', { authMode: mode }, context);
    res.json({ authMode: mode });
  });

  // Login
  app.post(api.auth.login.path, async (req, res) => {
    const context = { requestId: req.requestId };
    try {
      const { email, password } = api.auth.login.input.parse(req.body);
      logger.info('API', 'auth.login', 'REQUEST', 'Login attempt', { email }, context);

      const authMode = process.env.AUTH_MODE === 'LDAP' ? 'LDAP' : 'LOCAL';
      let user = await storage.getUserByEmail(email);
      let authenticated = false;

      if (authMode === 'LDAP') {
        const ldapResult = await authenticateLDAP(email, password);
        
        if (ldapResult.success) {
          authenticated = true;
          logger.info('API', 'auth.login', 'LDAP_SUCCESS', 'LDAP authentication succeeded', { email }, context);

          if (!user) {
            logger.info('API', 'auth.login', 'PROVISION_USER', 'Creating new LDAP user', { email }, context);
            const fullName = deriveFullNameFromEmail(email);
            const passwordHash = await hashPassword(password);
            const now = new Date();
            
            user = await storage.createUser({
              email,
              fullName,
              authSource: 'LDAP',
              passwordHash,
              isActive: true,
            });
            await storage.updateUserLastLogin(user.userId);
            logger.info('API', 'auth.login', 'USER_CREATED', 'LDAP user provisioned', 
              { email, userId: user.userId, fullName }, context);
          } else {
            if (user.authSource !== 'LDAP') {
              logger.warn('API', 'auth.login', 'AUTH_SOURCE_MISMATCH', 
                'User exists but auth_source is not LDAP', { email, authSource: user.authSource }, context);
              return res.status(401).json({ message: "Invalid credentials" });
            }

            await storage.updateUserLastLogin(user.userId);
            
            if (!user.passwordHash) {
              logger.info('API', 'auth.login', 'STORE_PASSWORD', 'Storing password hash for existing user', { email }, context);
              const passwordHash = await hashPassword(password);
              await storage.updateUserPasswordHash(user.userId, passwordHash);
            }
          }
        } else if (ldapResult.isConnectionError) {
          logger.warn('API', 'auth.login', 'LDAP_CONNECTION_ERROR', 'LDAP server unreachable, attempting local fallback', { email }, context);
          
          if (!user || !user.passwordHash) {
            return res.status(503).json({ message: "Authentication service unavailable" });
          }

          if (user.authSource === 'LDAP') {
            const isValid = await verifyPassword(password, user.passwordHash);
            if (isValid) {
              authenticated = true;
              await storage.updateUserLastLogin(user.userId);
              logger.info('API', 'auth.login', 'LOCAL_FALLBACK_SUCCESS', 'Local fallback succeeded for LDAP user', { email }, context);
            } else {
              return res.status(503).json({ message: "Authentication service unavailable" });
            }
          } else {
            return res.status(503).json({ message: "Authentication service unavailable" });
          }
        } else {
          logger.warn('API', 'auth.login', 'LDAP_AUTH_FAILED', 'LDAP authentication failed', { email }, context);
          return res.status(401).json({ message: "Invalid credentials" });
        }
      } else {
        if (!user || !user.passwordHash) {
          logger.warn('API', 'auth.login', 'AUTH_FAILED', 'User not found or no password hash', { email }, context);
          return res.status(401).json({ message: "Invalid credentials" });
        }

        if (user.authSource === 'LDAP') {
          logger.warn('API', 'auth.login', 'AUTH_SOURCE_MISMATCH', 
            'LDAP user attempted LOCAL login', { email }, context);
          return res.status(401).json({ message: "Invalid credentials" });
        }

        const isValid = await verifyPassword(password, user.passwordHash);
        if (!isValid) {
          logger.warn('API', 'auth.login', 'AUTH_FAILED', 'Password verification failed', { email }, context);
          return res.status(401).json({ message: "Invalid credentials" });
        }

        authenticated = true;
        await storage.updateUserLastLogin(user.userId);
      }

      if (!authenticated || !user) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      const token = jwt.sign({ userId: user.userId, email: user.email, name: user.fullName }, JWT_SECRET, { expiresIn: '24h' });
      
      logger.info('API', 'auth.login', 'SUCCESS', 'Login succeeded', { email, userId: user.userId }, context);
      res.json({ token, user });
    } catch (e: any) {
      logger.error('API', 'auth.login', 'ERROR', 'Login request failed', e, context);
      if (e instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid request", errors: e.errors });
      }
      res.status(400).json({ message: "Invalid request" });
    }
  });

  // Signup
  app.post(api.auth.signup.path, async (req, res) => {
    const context = { requestId: req.requestId };
    try {
      const authMode = process.env.AUTH_MODE === 'LDAP' ? 'LDAP' : 'LOCAL';
      
      if (authMode === 'LDAP') {
        logger.warn('API', 'signup', 'BLOCKED', 'Signup blocked in LDAP mode', {}, context);
        return res.status(403).json({ message: "Signup is not available in LDAP mode" });
      }

      const input = api.auth.signup.input.parse(req.body);
      logger.info('API', 'signup', 'REQUEST', 'Signup attempt', { email: input.email }, context);
      
      // Check existing
      const existing = await storage.getUserByEmail(input.email);
      if (existing) {
        logger.warn('API', 'signup', 'VALIDATION_FAILED', 'Email already exists', { email: input.email }, context);
        return res.status(400).json({ message: "Email already exists" });
      }

      const hashedPassword = await hashPassword(input.password);
      const newUser = await storage.createUser({
        email: input.email,
        fullName: input.fullName,
        authSource: 'LOCAL',
        passwordHash: hashedPassword,
        isActive: true
      });

      logger.info('API', 'signup', 'SUCCESS', 'User created', { email: input.email, userId: newUser.userId }, context);
      res.status(201).json(newUser);
    } catch (e: any) {
      logger.error('API', 'signup', 'ERROR', 'Signup failed', e, context);
      res.status(400).json({ message: "Error creating user" });
    }
  });

  // Me
  app.get(api.auth.me.path, authenticateToken, async (req, res) => {
    // @ts-ignore
    const user = await storage.getUser(req.user.userId);
    if (!user) return res.status(401).json({ message: "User not found" });
    res.json(user);
  });

  // ==========================================
  // APP ROUTES (Protected)
  // ==========================================

  // Permissions info
  app.get('/api/auth/permissions', authenticateToken, async (req, res) => {
    try {
      if (!req.user || !req.user.email) return res.json({ isAdmin: false, assignedTaskIds: [] });
      const userIsAdmin = isAdmin(req.user.email);
      const { data: tasks } = await storage.getTasks({ assignedTo: req.user.email }, 1, 1000);
      const assignedTaskIds = tasks.map(t => t.taskId);
      res.json({ isAdmin: userIsAdmin, assignedTaskIds });
    } catch (e) {
      res.status(500).json({ isAdmin: false, assignedTaskIds: [] });
    }
  });

  // Users
  app.get(api.users.list.path, authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      logger.info('API', 'users.list', 'REQUEST', 'Get users list', {}, context);
      const users = await storage.getUsers();
      logger.info('API', 'users.list', 'SUCCESS', 'Users retrieved', { count: users.length }, context);
      res.json(users);
    } catch (e: any) {
      logger.error('API', 'users.list', 'ERROR', 'Failed to get users', e, context);
      res.status(500).json({ message: "Error retrieving users" });
    }
  });

  app.patch("/api/users/settings", authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      logger.info('API', 'users.settings', 'REQUEST', 'Update user settings', {}, context);
      // @ts-ignore
      const updated = await storage.updateUserSettings(req.user.userId, req.body);
      logger.info('API', 'users.settings', 'SUCCESS', 'Settings updated', {}, context);
      res.json(updated);
    } catch (e: any) {
      logger.error('API', 'users.settings', 'ERROR', 'Failed to update settings', e, context);
      res.status(400).json({ message: "Error updating settings" });
    }
  });

  // Banks
  app.get(api.banks.list.path, authenticateToken, async (req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const result = await storage.getBanks(page, limit);
    res.json({ ...result, page, limit });
  });

  app.post(api.banks.create.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const input = api.banks.create.input.parse(req.body);
      logger.info('API', 'banks.create', 'REQUEST', 'Create bank', { bankName: input.bankName }, context);
      
      const bank = await storage.createBank(input);
      // @ts-ignore
      await logAudit('BANK', bank.bankId, 'ALL', null, JSON.stringify(bank), req.user.email);
      
      logger.info('API', 'banks.create', 'SUCCESS', 'Bank created', { bankId: bank.bankId, bankName: bank.bankName }, context);
      res.status(201).json(bank);
    } catch (e: any) {
      logger.error('API', 'banks.create', 'ERROR', 'Failed to create bank', e, context);
      res.status(400).json({ message: "Validation error or Duplicate" });
    }
  });

  app.get(api.banks.get.path, authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const bankId = Number(req.params.id);
      logger.info('API', 'banks.get', 'REQUEST', 'Get bank', { bankId }, context);
      const bank = await storage.getBank(bankId);
      if (!bank) {
        logger.warn('API', 'banks.get', 'NOT_FOUND', 'Bank not found', { bankId }, context);
        return res.status(404).json({ message: "Not found" });
      }
      logger.info('API', 'banks.get', 'SUCCESS', 'Bank retrieved', { bankId }, context);
      res.json(bank);
    } catch (e: any) {
      logger.error('API', 'banks.get', 'ERROR', 'Failed to get bank', e, context);
      res.status(500).json({ message: "Error retrieving bank" });
    }
  });

  app.put(api.banks.update.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const input = api.banks.update.input.parse(req.body);
      const bankId = Number(req.params.id);
      logger.info('API', 'banks.update', 'REQUEST', 'Update bank', { bankId, bankName: input.bankName }, context);
      
      const oldBank = await storage.getBank(bankId);
      const updated = await storage.updateBank(bankId, input);
      if (!updated) {
        logger.warn('API', 'banks.update', 'NOT_FOUND', 'Bank not found', { bankId }, context);
        return res.status(404).json({ message: "Not found" });
      }
      
      // @ts-ignore
      await logAudit('BANK', updated.bankId, 'UPDATE', JSON.stringify(oldBank), JSON.stringify(updated), req.user.email);
      logger.info('API', 'banks.update', 'SUCCESS', 'Bank updated', { bankId: updated.bankId }, context);
      res.json(updated);
    } catch (e: any) {
      logger.error('API', 'banks.update', 'ERROR', 'Failed to update bank', e, context);
      res.status(400).json({ message: "Error updating bank" });
    }
  });

  app.put(api.projects.update.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const input = api.projects.update.input.parse(req.body);
      const id = Number(req.params.id);
      logger.info('API', 'projects.update', 'REQUEST', 'Update project', { projectId: id, projectName: input.projectName }, context);
      
      const oldProject = await storage.getProject(id);
      if (!oldProject) {
        logger.warn('API', 'projects.update', 'NOT_FOUND', 'Project not found', { projectId: id }, context);
        return res.status(404).json({ message: "Project not found" });
      }
      
      const updated = await storage.updateProject(id, input);
      if (!updated) {
        logger.warn('API', 'projects.update', 'UPDATE_FAILED', 'Update failed', { projectId: id }, context);
        return res.status(404).json({ message: "Update failed" });
      }
      
      // @ts-ignore
      await logAudit('PROJECT', id, 'UPDATE', JSON.stringify(oldProject), JSON.stringify(updated), req.user.email);
      logger.info('API', 'projects.update', 'SUCCESS', 'Project updated', { projectId: id }, context);
      res.json(updated);
    } catch (e: any) {
      logger.error('API', 'projects.update', 'ERROR', 'Failed to update project', e, context);
      res.status(400).json({ message: "Error updating project" });
    }
  });

  app.delete(api.projects.delete.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const id = Number(req.params.id);
      logger.info('API', 'projects.delete', 'REQUEST', 'Delete project', { projectId: id }, context);
      
      const oldProject = await storage.getProject(id);
      if (!oldProject) {
        logger.warn('API', 'projects.delete', 'NOT_FOUND', 'Project not found', { projectId: id }, context);
        return res.status(404).json({ message: "Project not found" });
      }
      
      // Delete project attachments from disk
      const attachments = await storage.getAttachments(id);
      for (const attachment of attachments) {
        try {
          if (fs.existsSync(attachment.storagePath)) {
            fs.unlinkSync(attachment.storagePath);
          }
        } catch (err: any) {
          logger.error('API', 'projects.delete', 'FILE_DELETE_ERROR', 'Failed to delete file from disk', err, 
            { ...context, filePath: attachment.storagePath });
        }
      }
      
      await storage.deleteProject(id);
      
      // @ts-ignore
      await logAudit('PROJECT', id, 'DELETE', JSON.stringify(oldProject), 'DELETED', req.user.email);
      logger.info('API', 'projects.delete', 'SUCCESS', 'Project deleted', { projectId: id }, context);
      res.sendStatus(204);
    } catch (e: any) {
      logger.error('API', 'projects.delete', 'ERROR', 'Failed to delete project', e, context);
      res.status(400).json({ message: "Error deleting project" });
    }
  });

  app.delete(api.banks.delete.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const id = Number(req.params.id);
      logger.info('API', 'banks.delete', 'REQUEST', 'Delete bank', { bankId: id }, context);
      
      const oldBank = await storage.getBank(id);
      if (!oldBank) {
        logger.warn('API', 'banks.delete', 'NOT_FOUND', 'Bank not found', { bankId: id }, context);
        return res.status(404).json({ message: "Bank not found" });
      }
      
      await storage.deleteBank(id);
      
      // @ts-ignore
      await logAudit('BANK', id, 'DELETE', JSON.stringify(oldBank), 'DELETED', req.user.email);
      logger.info('API', 'banks.delete', 'SUCCESS', 'Bank deleted', { bankId: id }, context);
      res.sendStatus(204);
    } catch (e: any) {
      logger.error('API', 'banks.delete', 'ERROR', 'Failed to delete bank', e, context);
      res.status(400).json({ message: "Error deleting bank" });
    }
  });

  // Projects
  app.get(api.projects.list.path, authenticateToken, async (req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const bankId = req.query.bankId ? Number(req.query.bankId) : undefined;
    const result = await storage.getProjects(page, limit, bankId);
    res.json({ ...result, page, limit });
  });

  app.post(api.projects.create.path, authenticateToken, requireAdmin, async (req, res) => {
    try {
      const input = api.projects.create.input.parse(req.body);
      // Logic: One SUPPORT per bank, Unique PAF per bank
      // This is handled by DB constraints (unique indexes) which will throw errors.
      // We can also check manually if we want nicer error messages.
      
      const project = await storage.createProject(input);
      // @ts-ignore
      await logAudit('PROJECT', project.projId, 'ALL', null, JSON.stringify(project), req.user.email);
      res.status(201).json(project);
    } catch (e: any) {
      if (e.code === '23505') { // Postgres unique violation
         return res.status(400).json({ message: "Duplicate PAF code or Support project limit reached." });
      }
      res.status(400).json({ message: "Error creating project" });
    }
  });

  // Tasks
  app.get(api.tasks.list.path, authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 20;
      const filters = req.query;
      logger.info('API', 'tasks.list', 'REQUEST', 'Get tasks list', { page, limit, filters }, context);
      const result = await storage.getTasks(filters, page, limit);
      logger.info('API', 'tasks.list', 'SUCCESS', 'Tasks retrieved', { count: result.data.length, total: result.total }, context);
      res.json({ ...result, page, limit });
    } catch (e: any) {
      logger.error('API', 'tasks.list', 'ERROR', 'Failed to get tasks', e, context);
      res.status(500).json({ message: "Error retrieving tasks" });
    }
  });

  app.post(api.tasks.create.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const input = api.tasks.create.input.parse(req.body);
      logger.info('API', 'tasks.create', 'REQUEST', 'Create task', 
        { projectId: input.projectId, assignedTo: input.assignedTo }, context);
      
      validateTaskDates(input);
      
      const task = await storage.createTask(input);
      
      // Auto-watch for assignee and notify
      if (input.assignedTo) {
        const assignedUser = await storage.getUserByEmail(input.assignedTo);
        // @ts-ignore
        const creatorUserId = req.user.userId;
        if (assignedUser) {
          await storage.addWatcher(task.taskId, assignedUser.userId);
          notifyAssignee(task.taskId, creatorUserId, input.assignedTo);
        }
      }
      
      // @ts-ignore
      await logAudit('TASK', task.taskId, 'ALL', null, JSON.stringify(task), req.user.email);
      logger.info('API', 'tasks.create', 'SUCCESS', 'Task created', { taskId: task.taskId }, context);
      res.status(201).json(task);
    } catch (e: any) {
      logger.error('API', 'tasks.create', 'ERROR', 'Failed to create task', e, context);
      const message = e.message || "Validation error";
      res.status(400).json({ message });
    }
  });

  app.put(api.tasks.update.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const input = api.tasks.update.input.parse(req.body);
      const id = Number(req.params.id);
      logger.info('API', 'tasks.update', 'REQUEST', 'Update task', { taskId: id }, context);
      
      const oldTask = await storage.getTask(id);
      if (!oldTask) {
        logger.warn('API', 'tasks.update', 'NOT_FOUND', 'Task not found', { taskId: id }, context);
        return res.status(404).json({ message: "Task not found" });
      }
      
      const mergedDates = {
        appReceivedDate: input.appReceivedDate !== undefined ? input.appReceivedDate : oldTask.appReceivedDate,
        startDate: input.startDate !== undefined ? input.startDate : oldTask.startDate,
        dueDate: input.dueDate !== undefined ? input.dueDate : oldTask.dueDate,
        releaseDate: input.releaseDate !== undefined ? input.releaseDate : oldTask.releaseDate,
      };
      validateTaskDates(mergedDates);
      
      const updated = await storage.updateTask(id, input);
      if (!updated) {
        logger.warn('API', 'tasks.update', 'NOT_FOUND', 'Task not found or update failed', { taskId: id }, context);
        return res.status(404).json({ message: "Not found" });
      }
      
      // @ts-ignore
      const userId = req.user.userId;
      
      // Track changes and create events for watchers
      const trackedFields = [
        { field: 'taskStatus', eventType: 'status_changed' },
        { field: 'priority', eventType: 'priority_changed' },
        { field: 'taskDescription', eventType: 'description_changed' },
        { field: 'assignedTo', eventType: 'assigned_to_changed' },
      ];
      
      const changesMade = [];
      for (const { field, eventType } of trackedFields) {
        const oldVal = (oldTask as any)[field];
        const newVal = (updated as any)[field];
        if (oldVal !== newVal) {
          await storage.createTaskEvent({
            taskId: id,
            eventType,
            oldValue: oldVal || null,
            newValue: newVal || null,
            changedByUserId: userId,
          });
          changesMade.push({ eventType, oldValue: oldVal ? String(oldVal) : null, newValue: newVal ? String(newVal) : null });
        }
      }
      if (changesMade.length > 0) {
        notifyWatchers(id, changesMade, userId);
      }
      
      // Auto-watch logic for reassignment
      if (oldTask.assignedTo !== updated.assignedTo) {
        // Remove old watcher if they were assigned
        if (oldTask.assignedTo) {
          const oldUser = await storage.getUserByEmail(oldTask.assignedTo);
          if (oldUser) {
            await storage.removeWatcher(id, oldUser.userId);
          }
        }
        
        // Add new watcher and notify
        if (updated.assignedTo) {
          const newUser = await storage.getUserByEmail(updated.assignedTo);
          if (newUser) {
            // Check if they are already watching just in case to safely avoid dupes although DB handles it
            const isWatching = await storage.isWatching(id, newUser.userId);
            if (!isWatching) {
              await storage.addWatcher(id, newUser.userId);
            }
            // @ts-ignore
            notifyAssignee(id, req.user.userId, updated.assignedTo);
          }
        }
      }
      
      // @ts-ignore
      await logAudit('TASK', updated.taskId, 'UPDATE', JSON.stringify(oldTask), JSON.stringify(updated), req.user.email);
      logger.info('API', 'tasks.update', 'SUCCESS', 'Task updated', { taskId: id }, context);
      res.json(updated);
    } catch (e: any) {
      logger.error('API', 'tasks.update', 'ERROR', 'Failed to update task', e, context);
      const message = e.message || "Error updating";
      res.status(400).json({ message });
    }
  });

  // Task Watch/Unwatch
  app.post("/api/tasks/:taskId/watch", authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId };
    try {
      const taskId = Number(req.params.taskId);
      // @ts-ignore
      const userId = req.user.userId;
      
      const task = await storage.getTask(taskId);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      const isAlreadyWatching = await storage.isWatching(taskId, userId);
      if (isAlreadyWatching) {
        return res.json({ watching: true, message: "Already watching" });
      }
      
      await storage.addWatcher(taskId, userId);
      logger.info('API', 'tasks.watch', 'SUCCESS', 'User started watching task', { taskId, userId }, context);
      res.json({ watching: true });
    } catch (e: any) {
      logger.error('API', 'tasks.watch', 'ERROR', 'Failed to watch task', e, context);
      res.status(400).json({ message: "Error watching task" });
    }
  });

  app.delete("/api/tasks/:taskId/watch", authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId };
    try {
      const taskId = Number(req.params.taskId);
      // @ts-ignore
      const userId = req.user.userId;
      
      await storage.removeWatcher(taskId, userId);
      logger.info('API', 'tasks.unwatch', 'SUCCESS', 'User stopped watching task', { taskId, userId }, context);
      res.json({ watching: false });
    } catch (e: any) {
      logger.error('API', 'tasks.unwatch', 'ERROR', 'Failed to unwatch task', e, context);
      res.status(400).json({ message: "Error unwatching task" });
    }
  });

  app.get("/api/tasks/:taskId/watch", authenticateToken, async (req, res) => {
    try {
      const taskId = Number(req.params.taskId);
      // @ts-ignore
      const userId = req.user.userId;
      
      const isWatching = await storage.isWatching(taskId, userId);
      const watchers = await storage.getTaskWatchers(taskId);
      res.json({ watching: isWatching, watcherCount: watchers.length });
    } catch (e: any) {
      res.status(400).json({ message: "Error checking watch status" });
    }
  });

  app.delete(api.tasks.delete.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const id = Number(req.params.id);
      logger.info('API', 'tasks.delete', 'REQUEST', 'Delete task', { taskId: id }, context);
      
      await storage.deleteTask(id);
      // @ts-ignore
      await logAudit('TASK', id, 'DELETE', 'EXISTING', 'DELETED', req.user.email);
      
      logger.info('API', 'tasks.delete', 'SUCCESS', 'Task deleted', { taskId: id }, context);
      res.status(204).send();
    } catch (e: any) {
      logger.error('API', 'tasks.delete', 'ERROR', 'Failed to delete task', e, context);
      res.status(400).json({ message: "Error deleting task" });
    }
  });

  app.get('/api/tasks/export', authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const filters = req.query;
      logger.info('API', 'tasks.export', 'REQUEST', 'Export tasks to Excel', { filters }, context);
      
      const tasks = await storage.getTasksForExport(filters);
      const users = await storage.getUsers();
      const userMap = new Map<string, string>();
      users.forEach(user => {
        userMap.set(user.email, user.fullName || user.email);
      });
      
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Tasks');
      
      worksheet.columns = [
        { header: 'Task Description', key: 'taskDescription', width: 40 },
        { header: 'Bank', key: 'bankName', width: 20 },
        { header: 'Project', key: 'projectName', width: 30 },
        { header: 'PAF Code', key: 'pafCode', width: 15 },
        { header: 'Assigned To', key: 'assignedTo', width: 25 },
        { header: 'Status', key: 'taskStatus', width: 15 },
        { header: 'Priority', key: 'priority', width: 12 },
        { header: 'Start Date', key: 'startDate', width: 15 },
        { header: 'App Received', key: 'appReceivedDate', width: 15 },
        { header: 'Due Date', key: 'dueDate', width: 15 },
        { header: 'Release Date', key: 'releaseDate', width: 15 },
        { header: 'Comments', key: 'comments', width: 50 },
      ];
      
      const borderStyle = {
        style: 'thin' as const,
        color: { argb: 'FF000000' }
      };
      
      const headerRow = worksheet.getRow(1);
      headerRow.font = { bold: true };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE0E0E0' }
      };
      headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
      for (let col = 1; col <= 12; col++) {
        const cell = headerRow.getCell(col);
        cell.border = {
          top: borderStyle,
          left: borderStyle,
          bottom: borderStyle,
          right: borderStyle
        };
      }
      worksheet.views = [{ state: 'frozen', ySplit: 1 }];
      
      tasks.forEach((task) => {
        const commentsText = task.comments && task.comments.length > 0
          ? task.comments.map((c: any) => `${c.commentedBy}: ${c.commentText}`).join('\n')
          : '';
        
        const assignedToName = task.assignedTo 
          ? (userMap.get(task.assignedTo) || task.assignedTo)
          : 'Unassigned';
        
        const row = worksheet.addRow({
          taskDescription: task.taskDescription || '',
          bankName: task.bankName || '-',
          projectName: task.projectName || '-',
          pafCode: task.pafCode || '-',
          assignedTo: assignedToName,
          taskStatus: task.taskStatus || '',
          priority: task.priority || '',
          startDate: task.startDate ? new Date(task.startDate) : null,
          appReceivedDate: task.appReceivedDate ? new Date(task.appReceivedDate) : null,
          dueDate: task.dueDate ? new Date(task.dueDate) : null,
          releaseDate: task.releaseDate ? new Date(task.releaseDate) : null,
          comments: commentsText,
        });
        
        for (let col = 1; col <= 12; col++) {
          const cell = row.getCell(col);
          cell.border = {
            top: borderStyle,
            left: borderStyle,
            bottom: borderStyle,
            right: borderStyle
          };
        }
        
        const dateColumns = ['startDate', 'appReceivedDate', 'dueDate', 'releaseDate'];
        dateColumns.forEach(col => {
          const cell = row.getCell(col);
          if (cell.value) {
            cell.numFmt = 'mm/dd/yyyy';
          }
        });
        
        const textColumns = ['taskDescription', 'bankName', 'projectName', 'pafCode', 'assignedTo', 'taskStatus', 'priority', 'comments'];
        textColumns.forEach(col => {
          const cell = row.getCell(col);
          cell.alignment = { wrapText: true, vertical: 'top' };
        });
      });
      
      const lastRow = worksheet.rowCount;
      const lastColumnLetter = String.fromCharCode(64 + 12);
      if (lastRow > 1) {
        worksheet.addTable({
          name: 'TasksTable',
          ref: `A1:${lastColumnLetter}${lastRow}`,
          headerRow: true,
          totalsRow: false,
          style: {
            theme: 'TableStyleMedium9',
            showRowStripes: true,
          },
          columns: [
            { name: 'Task Description', filterButton: true },
            { name: 'Bank', filterButton: true },
            { name: 'Project', filterButton: true },
            { name: 'PAF Code', filterButton: true },
            { name: 'Assigned To', filterButton: true },
            { name: 'Status', filterButton: true },
            { name: 'Priority', filterButton: true },
            { name: 'Start Date', filterButton: true },
            { name: 'App Received', filterButton: true },
            { name: 'Due Date', filterButton: true },
            { name: 'Release Date', filterButton: true },
            { name: 'Comments', filterButton: true },
          ],
          rows: [],
        });
      }
      
      
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      const filename = `tasks_export_${timestamp}.xlsx`;
      
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      
      await workbook.xlsx.write(res);
      res.end();
      
      await storage.createAuditLog({
        entityType: 'TASK',
        entityId: tasks.length > 0 ? (tasks[0].taskId as number) : 1,
        fieldName: 'EXPORT',
        oldValue: null,
        newValue: JSON.stringify({ filters, taskCount: tasks.length }),
        changedBy: req.user?.email || 'unknown'
      });
      
      logger.info('API', 'tasks.export', 'SUCCESS', 'Tasks exported to Excel', { taskCount: tasks.length }, context);
    } catch (e: any) {
      logger.error('API', 'tasks.export', 'ERROR', 'Failed to export tasks', e, context);
      res.status(500).json({ message: "Error exporting tasks" });
    }
  });

  // Comments
  app.get(api.comments.list.path, authenticateToken, async (req, res) => {
    const taskId = Number(req.params.taskId);
    const comments = await storage.getComments(taskId);
    res.json(comments);
  });

  app.post(api.comments.create.path, authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const taskId = Number(req.params.taskId);
      
      // Permission check: Admin or assigned to this task
      if (!isAdmin(req.user?.email)) {
        const task = await storage.getTask(taskId);
        if (!task || task.assignedTo !== req.user?.email) {
          return res.status(403).json({ message: "You can only comment on tasks assigned to you" });
        }
      }

      const input = api.comments.create.input.parse(req.body);
      logger.info('API', 'comments.create', 'REQUEST', 'Create comment', { taskId }, context);
      const user = req.user;
      const comment = await storage.createComment({
        taskId,
        commentText: input.commentText,
        commentedBy: user?.email || user?.name || 'Unknown'
      });
      
      // Create event and notify watchers for comment
      // @ts-ignore
      const userId = req.user.userId;
      await storage.createTaskEvent({
        taskId,
        eventType: 'comment_added',
        oldValue: null,
        newValue: input.commentText.substring(0, 100),
        changedByUserId: userId,
      });
      notifyWatchers(taskId, [{ eventType: 'comment_added', oldValue: null, newValue: input.commentText.substring(0, 100) }], userId);
      
      logger.info('API', 'comments.create', 'SUCCESS', 'Comment created', { taskId, commentId: comment.commentId }, context);
      res.status(201).json(comment);
    } catch (e: any) {
      logger.error('API', 'comments.create', 'ERROR', 'Failed to create comment', e, context);
      res.status(400).json({ message: "Error creating comment" });
    }
  });

  // Dashboard
  app.get(api.dashboard.stats.path, authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      logger.info('API', 'dashboard.stats', 'REQUEST', 'Get dashboard stats', {}, context);
      const stats = await storage.getDashboardStats();
      logger.info('API', 'dashboard.stats', 'SUCCESS', 'Dashboard stats retrieved', { releasesThisWeek: stats.releasesThisWeek }, context);
      res.json(stats);
    } catch (e: any) {
      logger.error('API', 'dashboard.stats', 'ERROR', 'Failed to get dashboard stats', e, context);
      res.status(500).json({ message: "Error retrieving dashboard stats" });
    }
  });

  // Audit
  app.get(api.audit.list.path, authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 20;
      logger.info('API', 'audit.list', 'REQUEST', 'Get audit logs', { page, limit, filters: req.query }, context);
      const result = await storage.getAuditLogs(page, limit, req.query);
      logger.info('API', 'audit.list', 'SUCCESS', 'Audit logs retrieved', { count: result.data.length, total: result.total }, context);
      res.json({ ...result, page, limit });
    } catch (e: any) {
      logger.error('API', 'audit.list', 'ERROR', 'Failed to get audit logs', e, context);
      res.status(500).json({ message: "Error retrieving audit logs" });
    }
  });

  // ==========================================
  // ATTACHMENTS
  // ==========================================
  
  // List attachments for a project
  app.get("/api/projects/:projectId/attachments", authenticateToken, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const projectId = Number(req.params.projectId);
      logger.info('API', 'attachments.list', 'REQUEST', 'Get project attachments', { projectId }, context);
      
      const project = await storage.getProject(projectId);
      if (!project) {
        logger.warn('API', 'attachments.list', 'NOT_FOUND', 'Project not found', { projectId }, context);
        return res.status(404).json({ message: "Project not found" });
      }
      
      const attachments = await storage.getAttachments(projectId);
      logger.info('API', 'attachments.list', 'SUCCESS', 'Attachments retrieved', { projectId, count: attachments.length }, context);
      res.json(attachments);
    } catch (e: any) {
      logger.error('API', 'attachments.list', 'ERROR', 'Failed to get attachments', e, context);
      res.status(500).json({ message: "Error retrieving attachments" });
    }
  });

  // Upload attachments to a project
  app.post("/api/projects/:projectId/attachments", authenticateToken, requireAdmin, upload.array('files', 10), async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const projectId = Number(req.params.projectId);
      const project = await storage.getProject(projectId);
      if (!project) {
        logger.warn('API', 'attachments.upload', 'NOT_FOUND', 'Project not found', { projectId }, context);
        return res.status(404).json({ message: "Project not found" });
      }
      
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        logger.warn('API', 'attachments.upload', 'VALIDATION_FAILED', 'No files uploaded', { projectId }, context);
        return res.status(400).json({ message: "No files uploaded" });
      }

      // @ts-ignore
      const user = req.user;
      const uploadedAttachments = [];

      logger.info('API', 'attachments.upload', 'REQUEST', 'Starting file upload', 
        { projectId, fileCount: files.length, files: files.map(f => ({ name: f.originalname, size: f.size })) }, context);

      for (const file of files) {
        const attachment = await storage.createAttachment({
          projectId,
          fileName: file.originalname,
          fileType: file.mimetype,
          fileSize: file.size,
          storagePath: file.path,
          uploadedBy: user?.email || user?.name || 'Unknown'
        });
        uploadedAttachments.push(attachment);
        
        await logAudit('ATTACHMENT', attachment.attachmentId, 'UPLOAD', null, file.originalname, user?.email || 'Unknown');
        logger.info('API', 'attachments.upload', 'FILE_UPLOADED', 'File uploaded successfully', 
          { fileName: file.originalname, fileSize: file.size, attachmentId: attachment.attachmentId }, context);
      }

      logger.info('API', 'attachments.upload', 'SUCCESS', 'Upload completed', 
        { projectId, uploadedCount: uploadedAttachments.length }, context);
      res.status(201).json(uploadedAttachments);
    } catch (e: any) {
      logger.error('API', 'attachments.upload', 'ERROR', 'Attachment upload failed', e, context);
      if (e.message?.includes('Invalid file type')) {
        return res.status(400).json({ message: e.message });
      }
      res.status(400).json({ message: e.message || "Error uploading files" });
    }
  });

  // Download attachment
  app.get("/api/attachments/:id/download", async (req, res) => {
    const context = { requestId: req.requestId };
    try {
      const id = Number(req.params.id);
      logger.info('API', 'attachments.download', 'REQUEST', 'Download attachment', { attachmentId: id }, context);
      
      const token = (req.query.token as string) || (req.headers['authorization']?.split(' ')[1]);
      
      if (!token) {
        logger.warn('API', 'attachments.download', 'AUTH_FAILED', 'No token provided', { attachmentId: id }, context);
        return res.status(401).json({ message: "No token provided" });
      }
      
      // Verify token
      const decoded: any = jwt.verify(token, JWT_SECRET);
      if (!decoded) {
        logger.warn('API', 'attachments.download', 'AUTH_FAILED', 'Invalid token', { attachmentId: id }, context);
        return res.status(403).json({ message: "Invalid token" });
      }

      const attachment = await storage.getAttachment(id);
      if (!attachment) {
        logger.warn('API', 'attachments.download', 'NOT_FOUND', 'Attachment not found', { attachmentId: id }, context);
        return res.status(404).json({ message: "Attachment not found" });
      }
      
      logger.info('API', 'attachments.download', 'SUCCESS', 'Attachment download started', { attachmentId: id, fileName: attachment.fileName }, context);
      res.download(attachment.storagePath, attachment.fileName);
    } catch (e: any) {
      logger.error('API', 'attachments.download', 'ERROR', 'Download failed', e, context);
      res.status(401).json({ message: "Unauthorized or download error" });
    }
  });

  // Delete attachment
  app.delete("/api/attachments/:id", authenticateToken, requireAdmin, async (req, res) => {
    const context = { requestId: req.requestId, userId: req.user?.userId, email: req.user?.email };
    try {
      const id = Number(req.params.id);
      logger.info('API', 'attachments.delete', 'REQUEST', 'Delete attachment', { attachmentId: id }, context);
      
      const attachment = await storage.getAttachment(id);
      if (!attachment) {
        logger.warn('API', 'attachments.delete', 'NOT_FOUND', 'Attachment not found', { attachmentId: id }, context);
        return res.status(404).json({ message: "Attachment not found" });
      }
      
      // Delete file from disk
      if (fs.existsSync(attachment.storagePath)) {
        fs.unlinkSync(attachment.storagePath);
      }
      
      await storage.deleteAttachment(id);
      
      // @ts-ignore
      await logAudit('ATTACHMENT', id, 'DELETE', attachment.fileName, 'DELETED', req.user.email);
      logger.info('API', 'attachments.delete', 'SUCCESS', 'Attachment deleted', { attachmentId: id }, context);
      res.sendStatus(204);
    } catch (e: any) {
      logger.error('API', 'attachments.delete', 'ERROR', 'Failed to delete attachment', e, context);
      res.status(400).json({ message: "Error deleting attachment" });
    }
  });

  // Serve uploaded files
  app.use('/uploads', authenticateToken, (req, res, next) => {
    const filePath = path.join(uploadDir, req.path);
    if (fs.existsSync(filePath)) {
      res.sendFile(filePath);
    } else {
      res.status(404).json({ message: "File not found" });
    }
  });

  // Seed Data function
  await seedDatabase();

  return httpServer;
}

async function seedDatabase() {
  const users = await storage.getUsers();
  if (users.length === 0) {
    console.log("Seeding database...");
    // Create Admin User
    const hashedPassword = await hashPassword("admin123");
    await storage.createUser({
      email: "admin@example.com",
      fullName: "Admin User",
      authSource: "LOCAL",
      passwordHash: hashedPassword,
      isActive: true
    });

    // Create Sample Bank
    const bank = await storage.createBank({ bankName: "Global Bank" });
    
    // Create Sample Projects
    const pafProject = await storage.createProject({
      bankId: bank.bankId,
      projectName: "Migration 2026",
      pafCode: "PAF-2026-001",
      projectType: "PAF"
    });

    const supportProject = await storage.createProject({
      bankId: bank.bankId,
      projectName: "General Support",
      projectType: "SUPPORT"
    });

    // Create Tasks
    await storage.createTask({
      projectId: pafProject.projId,
      taskDescription: "Initial requirements gathering",
      assignedTo: "admin@example.com",
      priority: "High",
      taskStatus: "In Progress",
      startDate: new Date().toISOString(),
      dueDate: new Date(Date.now() + 86400000 * 7).toISOString()
    });
  }
}
