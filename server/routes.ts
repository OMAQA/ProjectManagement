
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
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function verifyPassword(password: string, stored: string) {
  const [hashed, salt] = stored.split(".");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return timingSafeEqual(Buffer.from(hashed, "hex"), buf);
}

// Middleware for JWT verification
const authenticateToken = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ message: "No token provided" });

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) return res.status(403).json({ message: "Invalid token" });
    // @ts-ignore
    req.user = user;
    next();
  });
};

// Helper for audit logging
async function logAudit(entityType: string, entityId: number, fieldName: string, oldValue: any, newValue: any, changedBy: string) {
  try {
    await storage.createAuditLog({
      entityType,
      entityId,
      fieldName,
      oldValue: String(oldValue),
      newValue: String(newValue),
      changedBy
    });
  } catch (e) {
    console.error("Failed to write audit log", e);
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
    // Config via env, default to LOCAL for now
    const mode = process.env.AUTH_MODE === 'LDAP' ? 'LDAP' : 'LOCAL';
    res.json({ authMode: mode });
  });

  // Login
  app.post(api.auth.login.path, async (req, res) => {
    try {
      const { email, password } = api.auth.login.input.parse(req.body);
      const user = await storage.getUserByEmail(email);

      // In real LDAP mode, verify against LDAP here.
      // For LOCAL mode:
      if (!user || !user.passwordHash) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      const isValid = await verifyPassword(password, user.passwordHash);
      if (!isValid) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      const token = jwt.sign({ userId: user.userId, email: user.email, name: user.fullName }, JWT_SECRET, { expiresIn: '24h' });
      
      // Update last login
      // await storage.updateUserLastLogin(user.userId); // Add if needed

      res.json({ token, user });
    } catch (e) {
      res.status(400).json({ message: "Invalid request" });
    }
  });

  // Signup
  app.post(api.auth.signup.path, async (req, res) => {
    try {
      const input = api.auth.signup.input.parse(req.body);
      
      // Check existing
      const existing = await storage.getUserByEmail(input.email);
      if (existing) {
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

      res.status(201).json(newUser);
    } catch (e) {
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

  // Users
  app.get(api.users.list.path, authenticateToken, async (req, res) => {
    const users = await storage.getUsers();
    res.json(users);
  });

  app.patch("/api/users/settings", authenticateToken, async (req, res) => {
    // @ts-ignore
    const updated = await storage.updateUserSettings(req.user.userId, req.body);
    res.json(updated);
  });

  // Banks
  app.get(api.banks.list.path, authenticateToken, async (req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const result = await storage.getBanks(page, limit);
    res.json({ ...result, page, limit });
  });

  app.post(api.banks.create.path, authenticateToken, async (req, res) => {
    try {
      const input = api.banks.create.input.parse(req.body);
      const bank = await storage.createBank(input);
      // @ts-ignore
      await logAudit('BANK', bank.bankId, 'ALL', null, JSON.stringify(bank), req.user.email);
      res.status(201).json(bank);
    } catch (e) {
      res.status(400).json({ message: "Validation error or Duplicate" });
    }
  });

  app.get(api.banks.get.path, authenticateToken, async (req, res) => {
    const bank = await storage.getBank(Number(req.params.id));
    if (!bank) return res.status(404).json({ message: "Not found" });
    res.json(bank);
  });

  app.put(api.banks.update.path, authenticateToken, async (req, res) => {
    try {
      const input = api.banks.update.input.parse(req.body);
      const oldBank = await storage.getBank(Number(req.params.id));
      const updated = await storage.updateBank(Number(req.params.id), input);
      if (!updated) return res.status(404).json({ message: "Not found" });
      
      // @ts-ignore
      await logAudit('BANK', updated.bankId, 'UPDATE', JSON.stringify(oldBank), JSON.stringify(updated), req.user.email);
      res.json(updated);
    } catch (e) {
      res.status(400).json({ message: "Error updating bank" });
    }
  });

  app.put(api.projects.update.path, authenticateToken, async (req, res) => {
    try {
      const input = api.projects.update.input.parse(req.body);
      const id = Number(req.params.id);
      const oldProject = await storage.getProject(id);
      if (!oldProject) return res.status(404).json({ message: "Project not found" });
      
      const updated = await storage.updateProject(id, input);
      if (!updated) return res.status(404).json({ message: "Update failed" });
      
      // @ts-ignore
      await logAudit('PROJECT', id, 'UPDATE', JSON.stringify(oldProject), JSON.stringify(updated), req.user.email);
      res.json(updated);
    } catch (e) {
      console.error("Project Update Error:", e);
      res.status(400).json({ message: "Error updating project" });
    }
  });

  app.delete(api.projects.delete.path, authenticateToken, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const oldProject = await storage.getProject(id);
      if (!oldProject) return res.status(404).json({ message: "Project not found" });
      
      // Delete project attachments from disk
      const attachments = await storage.getAttachments(id);
      for (const attachment of attachments) {
        try {
          if (fs.existsSync(attachment.storagePath)) {
            fs.unlinkSync(attachment.storagePath);
          }
        } catch (err) {
          console.error(`Failed to delete file from disk: ${attachment.storagePath}`, err);
        }
      }
      
      await storage.deleteProject(id);
      
      // @ts-ignore
      await logAudit('PROJECT', id, 'DELETE', JSON.stringify(oldProject), 'DELETED', req.user.email);
      res.sendStatus(204);
    } catch (e) {
      console.error("Project Delete Error:", e);
      res.status(400).json({ message: "Error deleting project" });
    }
  });

  app.delete(api.banks.delete.path, authenticateToken, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const oldBank = await storage.getBank(id);
      if (!oldBank) return res.status(404).json({ message: "Bank not found" });
      
      await storage.deleteBank(id);
      
      // @ts-ignore
      await logAudit('BANK', id, 'DELETE', JSON.stringify(oldBank), 'DELETED', req.user.email);
      res.sendStatus(204);
    } catch (e) {
      console.error("Bank Delete Error:", e);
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

  app.post(api.projects.create.path, authenticateToken, async (req, res) => {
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
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const filters = req.query;
    const result = await storage.getTasks(filters, page, limit);
    res.json({ ...result, page, limit });
  });

  app.post(api.tasks.create.path, authenticateToken, async (req, res) => {
    try {
      const input = api.tasks.create.input.parse(req.body);
      const task = await storage.createTask(input);
      // @ts-ignore
      await logAudit('TASK', task.taskId, 'ALL', null, JSON.stringify(task), req.user.email);
      res.status(201).json(task);
    } catch (e) {
      res.status(400).json({ message: "Validation error" });
    }
  });

  app.put(api.tasks.update.path, authenticateToken, async (req, res) => {
    try {
      const input = api.tasks.update.input.parse(req.body);
      const oldTask = await storage.getTask(Number(req.params.id));
      const updated = await storage.updateTask(Number(req.params.id), input);
      if (!updated) return res.status(404).json({ message: "Not found" });
      
      // @ts-ignore
      await logAudit('TASK', updated.taskId, 'UPDATE', JSON.stringify(oldTask), JSON.stringify(updated), req.user.email);
      res.json(updated);
    } catch (e) {
      res.status(400).json({ message: "Error updating" });
    }
  });

  app.delete(api.tasks.delete.path, authenticateToken, async (req, res) => {
    const id = Number(req.params.id);
    await storage.deleteTask(id);
    // @ts-ignore
    await logAudit('TASK', id, 'DELETE', 'EXISTING', 'DELETED', req.user.email);
    res.status(204).send();
  });

  // Comments
  app.get(api.comments.list.path, authenticateToken, async (req, res) => {
    const taskId = Number(req.params.taskId);
    const comments = await storage.getComments(taskId);
    res.json(comments);
  });

  app.post(api.comments.create.path, authenticateToken, async (req, res) => {
    try {
      const input = api.comments.create.input.parse(req.body);
      const taskId = Number(req.params.taskId);
      // @ts-ignore
      const user = req.user;
      const comment = await storage.createComment({
        taskId,
        commentText: input.commentText,
        commentedBy: user.email || user.name || 'Unknown'
      });
      res.status(201).json(comment);
    } catch (e) {
      res.status(400).json({ message: "Error creating comment" });
    }
  });

  // Dashboard
  app.get(api.dashboard.stats.path, authenticateToken, async (req, res) => {
    const stats = await storage.getDashboardStats();
    res.json(stats);
  });

  // Audit
  app.get(api.audit.list.path, authenticateToken, async (req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const result = await storage.getAuditLogs(page, limit, req.query);
    res.json({ ...result, page, limit });
  });

  // ==========================================
  // ATTACHMENTS
  // ==========================================
  
  // List attachments for a project
  app.get("/api/projects/:projectId/attachments", authenticateToken, async (req, res) => {
    const projectId = Number(req.params.projectId);
    const project = await storage.getProject(projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    
    const attachments = await storage.getAttachments(projectId);
    res.json(attachments);
  });

  // Upload attachments to a project
  app.post("/api/projects/:projectId/attachments", authenticateToken, upload.array('files', 10), async (req, res) => {
    try {
      const projectId = Number(req.params.projectId);
      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ message: "Project not found" });
      
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        return res.status(400).json({ message: "No files uploaded" });
      }

      // @ts-ignore
      const user = req.user;
      const uploadedAttachments = [];

      console.log(`[INFO] Starting upload for project ${projectId} (${files.length} files) by ${user.email}`);

      for (const file of files) {
        const attachment = await storage.createAttachment({
          projectId,
          fileName: file.originalname,
          fileType: file.mimetype,
          fileSize: file.size,
          storagePath: file.path,
          uploadedBy: user.email || user.name || 'Unknown'
        });
        uploadedAttachments.push(attachment);
        
        await logAudit('ATTACHMENT', attachment.attachmentId, 'UPLOAD', null, file.originalname, user.email);
        console.log(`[INFO] File uploaded: ${file.originalname} (${file.size} bytes)`);
      }

      console.log(`[INFO] Upload completed for project ${projectId}`);
      res.status(201).json(uploadedAttachments);
    } catch (e: any) {
      console.error("Attachment upload error:", e);
      if (e.message?.includes('Invalid file type')) {
        return res.status(400).json({ message: e.message });
      }
      res.status(400).json({ message: e.message || "Error uploading files" });
    }
  });

  // Download attachment
  app.get("/api/attachments/:id/download", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const token = (req.query.token as string) || (req.headers['authorization']?.split(' ')[1]);
      
      if (!token) return res.status(401).json({ message: "No token provided" });
      
      // Verify token
      const decoded: any = jwt.verify(token, JWT_SECRET);
      if (!decoded) return res.status(403).json({ message: "Invalid token" });

      const attachment = await storage.getAttachment(id);
      if (!attachment) return res.status(404).json({ message: "Attachment not found" });
      
      res.download(attachment.storagePath, attachment.fileName);
    } catch (e) {
      res.status(401).json({ message: "Unauthorized or download error" });
    }
  });

  // Delete attachment
  app.delete("/api/attachments/:id", authenticateToken, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const attachment = await storage.getAttachment(id);
      if (!attachment) return res.status(404).json({ message: "Attachment not found" });
      
      // Delete file from disk
      if (fs.existsSync(attachment.storagePath)) {
        fs.unlinkSync(attachment.storagePath);
      }
      
      await storage.deleteAttachment(id);
      
      // @ts-ignore
      await logAudit('ATTACHMENT', id, 'DELETE', attachment.fileName, 'DELETED', req.user.email);
      res.sendStatus(204);
    } catch (e) {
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
