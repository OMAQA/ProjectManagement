
import { 
  users, banks, projects, tasks, taskComments, auditLogs, projectAttachments, taskWatchers, taskEvents,
  type User, type InsertUser, type InsertBank, type InsertProject, type InsertTask, type InsertTaskComment, type InsertAuditLog,
  type Bank, type Project, type Task, type TaskComment, type AuditLog, type BankWithCounts, type ProjectWithCounts,
  type ProjectAttachment, type InsertProjectAttachment, type TaskWatcher, type InsertTaskWatcher, type TaskEvent, type InsertTaskEvent
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, asc, count, and, sql, ilike, gte, lte, inArray, or } from "drizzle-orm";
import { logger } from "./logger";

export interface IStorage {
  // Users
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getUsers(): Promise<User[]>;
  updateUserSettings(id: number, settings: { primaryColor?: string; secondaryColor?: string; themeMode?: string }): Promise<User | undefined>;
  updateUserLastLogin(id: number): Promise<void>;
  updateUserPasswordHash(id: number, passwordHash: string): Promise<void>;

  // Banks
  getBanks(page: number, limit: number): Promise<{ data: BankWithCounts[]; total: number }>;
  getBank(id: number): Promise<Bank | undefined>;
  createBank(bank: InsertBank): Promise<Bank>;
  updateBank(id: number, bank: Partial<InsertBank>): Promise<Bank | undefined>;
  deleteBank(id: number): Promise<void>;

  // Projects
  getProjects(page: number, limit: number, bankId?: number): Promise<{ data: ProjectWithCounts[]; total: number }>;
  getProject(id: number): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: number, project: Partial<InsertProject>): Promise<Project | undefined>;
  deleteProject(id: number): Promise<void>;

  // Tasks
  getTasks(filters: any, page: number, limit: number): Promise<{ data: any[]; total: number }>;
  getTasksForExport(filters: any): Promise<any[]>;
  getTask(id: number): Promise<Task | undefined>;
  createTask(task: InsertTask): Promise<Task>;
  updateTask(id: number, task: Partial<InsertTask>): Promise<Task | undefined>;
  deleteTask(id: number): Promise<void>;

  // Comments
  getComments(taskId: number): Promise<TaskComment[]>;
  createComment(comment: InsertTaskComment): Promise<TaskComment>;

  // Dashboard
  getDashboardStats(): Promise<any>;

  // Audit
  getAuditLogs(page: number, limit: number, filters?: any): Promise<{ data: AuditLog[]; total: number }>;
  createAuditLog(log: InsertAuditLog): Promise<AuditLog>;

  // Attachments
  getAttachments(projectId: number): Promise<ProjectAttachment[]>;
  createAttachment(attachment: InsertProjectAttachment): Promise<ProjectAttachment>;
  getAttachment(id: number): Promise<ProjectAttachment | undefined>;
  deleteAttachment(id: number): Promise<void>;

  // Task Watchers
  getTaskWatchers(taskId: number): Promise<(TaskWatcher & { user: User })[]>;
  isWatching(taskId: number, userId: number): Promise<boolean>;
  addWatcher(taskId: number, userId: number): Promise<TaskWatcher>;
  removeWatcher(taskId: number, userId: number): Promise<void>;

  // Task Events
  createTaskEvent(event: InsertTaskEvent): Promise<TaskEvent>;
  getTaskEvents(taskId: number): Promise<TaskEvent[]>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.userId, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async createUser(user: InsertUser): Promise<User> {
    const [newUser] = await db.insert(users).values(user).returning();
    return newUser;
  }

  async getUsers(): Promise<User[]> {
    return db.select().from(users).where(eq(users.isActive, true));
  }

  async updateUserSettings(id: number, settings: { primaryColor?: string; secondaryColor?: string; themeMode?: string }): Promise<User | undefined> {
    const [updated] = await db.update(users).set(settings).where(eq(users.userId, id)).returning();
    return updated;
  }

  async updateUserLastLogin(id: number): Promise<void> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'updateUserLastLogin', { id });
    try {
      await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.userId, id));
      logger.functionExit('STORAGE', 'updateUserLastLogin', true, Date.now() - start);
    } catch (error) {
      logger.functionExit('STORAGE', 'updateUserLastLogin', false, Date.now() - start, error);
      throw error;
    }
  }

  async updateUserPasswordHash(id: number, passwordHash: string): Promise<void> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'updateUserPasswordHash', { id });
    try {
      await db.update(users).set({ passwordHash }).where(eq(users.userId, id));
      logger.functionExit('STORAGE', 'updateUserPasswordHash', true, Date.now() - start);
    } catch (error) {
      logger.functionExit('STORAGE', 'updateUserPasswordHash', false, Date.now() - start, error);
      throw error;
    }
  }

  // Banks
  async getBanks(page: number, limit: number): Promise<{ data: BankWithCounts[]; total: number }> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getBanks', { page, limit });
    try {
      const offset = (page - 1) * limit;

      // We need to join to get counts. This is complex in Drizzle with strict types, so using a raw query or separate queries is often easier.
      // For simplicity/speed in prototype, we can fetch all banks and counts separately or use sql helpers.
      // Efficient way:
      const data = await db.select({
        bankId: banks.bankId,
        bankName: banks.bankName,
        bugTrackerUrl: banks.bugTrackerUrl,
        createdAt: banks.createdAt,
        projectsCount: count(projects.projId),
        // tasksCount is harder with single group by. Let's do projects count here.
      })
      .from(banks)
      .leftJoin(projects, eq(banks.bankId, projects.bankId))
      .groupBy(banks.bankId)
      .limit(limit)
      .offset(offset);

      // Get total
      const [totalRes] = await db.select({ count: count() }).from(banks);

      // To get exact spec requirement (tasks count per bank), we might need a subquery or separate aggregation.
      // For now, let's map and do a quick secondary query or keep it simple.
      // Let's iterate and fill tasks count.
      const enrichedData: BankWithCounts[] = [];
      for (const b of data) {
         const [tCount] = await db.select({ count: count() })
           .from(tasks)
           .innerJoin(projects, eq(tasks.projectId, projects.projId))
           .where(eq(projects.bankId, b.bankId));
         
         enrichedData.push({
           ...b,
           projectsCount: Number(b.projectsCount),
           tasksCount: Number(tCount.count)
         });
      }

      const result = { data: enrichedData, total: Number(totalRes.count) };
      logger.functionExit('STORAGE', 'getBanks', true, Date.now() - start, { count: enrichedData.length, total: result.total });
      return result;
    } catch (error) {
      logger.functionExit('STORAGE', 'getBanks', false, Date.now() - start, error);
      throw error;
    }
  }

  async getBank(id: number): Promise<Bank | undefined> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getBank', { id });
    try {
      const [bank] = await db.select().from(banks).where(eq(banks.bankId, id));
      logger.functionExit('STORAGE', 'getBank', true, Date.now() - start, { found: !!bank, bankId: bank?.bankId });
      return bank;
    } catch (error) {
      logger.functionExit('STORAGE', 'getBank', false, Date.now() - start, error);
      throw error;
    }
  }

  async createBank(bank: InsertBank): Promise<Bank> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'createBank', { bankName: bank.bankName });
    try {
      const [newBank] = await db.insert(banks).values(bank).returning();
      logger.functionExit('STORAGE', 'createBank', true, Date.now() - start, { bankId: newBank.bankId });
      return newBank;
    } catch (error) {
      logger.functionExit('STORAGE', 'createBank', false, Date.now() - start, error);
      throw error;
    }
  }

  async updateBank(id: number, bank: Partial<InsertBank>): Promise<Bank | undefined> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'updateBank', { id, bankName: bank.bankName });
    try {
      const [updated] = await db.update(banks).set(bank).where(eq(banks.bankId, id)).returning();
      logger.functionExit('STORAGE', 'updateBank', true, Date.now() - start, { updated: !!updated, bankId: updated?.bankId });
      return updated;
    } catch (error) {
      logger.functionExit('STORAGE', 'updateBank', false, Date.now() - start, error);
      throw error;
    }
  }

  async deleteBank(id: number): Promise<void> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'deleteBank', { id });
    try {
      await db.delete(banks).where(eq(banks.bankId, id));
      logger.functionExit('STORAGE', 'deleteBank', true, Date.now() - start);
    } catch (error) {
      logger.functionExit('STORAGE', 'deleteBank', false, Date.now() - start, error);
      throw error;
    }
  }

  // Projects
  async getProjects(page: number, limit: number, bankId?: number): Promise<{ data: ProjectWithCounts[]; total: number }> {
    const offset = (page - 1) * limit;
    
    let query = db.select({
      projId: projects.projId,
      bankId: projects.bankId,
      projectName: projects.projectName,
      pafCode: projects.pafCode,
      projectType: projects.projectType,
      createdAt: projects.createdAt,
      bankName: banks.bankName,
    })
    .from(projects)
    .leftJoin(banks, eq(projects.bankId, banks.bankId));

    if (bankId) {
      // @ts-ignore - dynamic query construction
      query.where(eq(projects.bankId, bankId));
    }

    // @ts-ignore
    const data = await query.limit(limit).offset(offset).orderBy(desc(projects.createdAt));

    // Total
    let countQuery = db.select({ count: count() }).from(projects);
    if (bankId) {
      // @ts-ignore
      countQuery.where(eq(projects.bankId, bankId));
    }
    const [totalRes] = await countQuery;

    // Add tasks count
    const enriched: ProjectWithCounts[] = [];
    for (const p of data) {
      const [tCount] = await db.select({ count: count() }).from(tasks).where(eq(tasks.projectId, p.projId));
      enriched.push({
        ...p,
        // @ts-ignore
        bankName: p.bankName, 
        tasksCount: Number(tCount.count)
      });
    }

    return { data: enriched, total: Number(totalRes.count) };
  }

  async getProject(id: number): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.projId, id));
    return project;
  }

  async createProject(project: InsertProject): Promise<Project> {
    const [newProj] = await db.insert(projects).values(project).returning();
    return newProj;
  }

  async updateProject(id: number, project: Partial<InsertProject>): Promise<Project | undefined> {
    const updateData = { ...project };
    if (updateData.projectType === 'SUPPORT') {
      updateData.pafCode = null;
    }
    const [updated] = await db.update(projects).set(updateData).where(eq(projects.projId, id)).returning();
    return updated;
  }

  async deleteProject(id: number): Promise<void> {
    await db.delete(projects).where(eq(projects.projId, id));
  }

  // Tasks
  async getTasks(filters: any, page: number, limit: number): Promise<{ data: any[]; total: number }> {
    const offset = (page - 1) * limit;
    
    let baseQuery = db.select({
      taskId: tasks.taskId,
      projectId: tasks.projectId,
      taskDescription: tasks.taskDescription,
      assignedTo: tasks.assignedTo,
      appReceivedDate: tasks.appReceivedDate,
      startDate: tasks.startDate,
      dueDate: tasks.dueDate,
      releaseDate: tasks.releaseDate,
      priority: tasks.priority,
      taskStatus: tasks.taskStatus,
      createdAt: tasks.createdAt,
      projectName: projects.projectName,
      bankName: banks.bankName,
      pafCode: projects.pafCode,
      commentCount: count(taskComments.commentId),
    })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.projId))
    .leftJoin(banks, eq(projects.bankId, banks.bankId))
    .leftJoin(taskComments, eq(tasks.taskId, taskComments.taskId));

    const conditions = [];
    if (filters.priority) {
      const vals = filters.priority.split(',');
      conditions.push(inArray(tasks.priority, vals));
    }
    if (filters.status) {
      const vals = filters.status.split(',');
      conditions.push(inArray(tasks.taskStatus, vals));
    }
    if (filters.projectId) {
      const vals = filters.projectId.split(',').map(Number);
      conditions.push(inArray(tasks.projectId, vals));
    }
    if (filters.bankId) {
      const vals = filters.bankId.split(',').map(Number);
      conditions.push(inArray(projects.bankId, vals));
    }
    if (filters.assignedTo) {
      const vals = filters.assignedTo.split(',');
      const actualAssignees = vals.filter((a: string) => a !== 'unassigned');
      const assignedConditions = [];
      if (actualAssignees.length > 0) {
        assignedConditions.push(inArray(tasks.assignedTo, actualAssignees));
      }
      if (vals.includes('unassigned')) {
        assignedConditions.push(sql`${tasks.assignedTo} IS NULL OR ${tasks.assignedTo} = ''`);
      }
      if (assignedConditions.length > 1) {
        conditions.push(or(...assignedConditions));
      } else if (assignedConditions.length === 1) {
        conditions.push(assignedConditions[0]);
      }
    }
    
    // Release Date range
    if (filters.releaseStartDate) conditions.push(gte(tasks.releaseDate, filters.releaseStartDate));
    if (filters.releaseEndDate) conditions.push(lte(tasks.releaseDate, filters.releaseEndDate));
    
    // Start Date range
    if (filters.startDateFrom) conditions.push(gte(tasks.startDate, filters.startDateFrom));
    if (filters.startDateTo) conditions.push(lte(tasks.startDate, filters.startDateTo));

    // Dates
    if (filters.startDate) conditions.push(gte(tasks.startDate, filters.startDate));
    if (filters.endDate) conditions.push(lte(tasks.dueDate, filters.endDate));

    if (conditions.length > 0) {
      // @ts-ignore
      baseQuery.where(and(...conditions));
    }

    // @ts-ignore
    const data = await baseQuery
      .groupBy(tasks.taskId, projects.projId, banks.bankId)
      .limit(limit)
      .offset(offset)
      .orderBy(desc(tasks.createdAt));

    // Total
    let countQuery = db.select({ count: count() }).from(tasks)
      .leftJoin(projects, eq(tasks.projectId, projects.projId));
    
    if (conditions.length > 0) {
      // @ts-ignore
      countQuery.where(and(...conditions));
    }
    const [totalRes] = await countQuery;

    return { data, total: Number(totalRes.count) };
  }

  async getTasksForExport(filters: any): Promise<any[]> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getTasksForExport', { filters });
    try {
      let baseQuery = db.select({
        taskId: tasks.taskId,
        projectId: tasks.projectId,
        taskDescription: tasks.taskDescription,
        assignedTo: tasks.assignedTo,
        appReceivedDate: tasks.appReceivedDate,
        startDate: tasks.startDate,
        dueDate: tasks.dueDate,
        releaseDate: tasks.releaseDate,
        priority: tasks.priority,
        taskStatus: tasks.taskStatus,
        createdAt: tasks.createdAt,
        projectName: projects.projectName,
        bankName: banks.bankName,
        pafCode: projects.pafCode,
      })
      .from(tasks)
      .leftJoin(projects, eq(tasks.projectId, projects.projId))
      .leftJoin(banks, eq(projects.bankId, banks.bankId));

      const conditions = [];
      if (filters.priority) {
        const vals = filters.priority.split(',');
        conditions.push(inArray(tasks.priority, vals));
      }
      if (filters.status) {
        const vals = filters.status.split(',');
        conditions.push(inArray(tasks.taskStatus, vals));
      }
      if (filters.projectId) {
        const vals = filters.projectId.split(',').map(Number);
        conditions.push(inArray(tasks.projectId, vals));
      }
      if (filters.bankId) {
        const vals = filters.bankId.split(',').map(Number);
        conditions.push(inArray(projects.bankId, vals));
      }
      if (filters.assignedTo) {
        const vals = filters.assignedTo.split(',');
        const actualAssignees = vals.filter((a: string) => a !== 'unassigned');
        const assignedConditions = [];
        if (actualAssignees.length > 0) {
          assignedConditions.push(inArray(tasks.assignedTo, actualAssignees));
        }
        if (vals.includes('unassigned')) {
          assignedConditions.push(sql`${tasks.assignedTo} IS NULL OR ${tasks.assignedTo} = ''`);
        }
        if (assignedConditions.length > 1) {
          conditions.push(or(...assignedConditions));
        } else if (assignedConditions.length === 1) {
          conditions.push(assignedConditions[0]);
        }
      }
      
      if (filters.releaseStartDate) conditions.push(gte(tasks.releaseDate, filters.releaseStartDate));
      if (filters.releaseEndDate) conditions.push(lte(tasks.releaseDate, filters.releaseEndDate));
      
      if (filters.startDateFrom) conditions.push(gte(tasks.startDate, filters.startDateFrom));
      if (filters.startDateTo) conditions.push(lte(tasks.startDate, filters.startDateTo));

      if (filters.startDate) conditions.push(gte(tasks.startDate, filters.startDate));
      if (filters.endDate) conditions.push(lte(tasks.dueDate, filters.endDate));

      if (conditions.length > 0) {
        // @ts-ignore
        baseQuery.where(and(...conditions));
      }

      // @ts-ignore
      const data = await baseQuery.orderBy(desc(tasks.createdAt));

      const taskIds = data.map(t => t.taskId);
      let commentsMap: Map<number, TaskComment[]> = new Map();

      if (taskIds.length > 0) {
        const comments = await db.select()
          .from(taskComments)
          .where(inArray(taskComments.taskId, taskIds))
          .orderBy(asc(taskComments.createdAt));

        comments.forEach(comment => {
          if (!commentsMap.has(comment.taskId)) {
            commentsMap.set(comment.taskId, []);
          }
          commentsMap.get(comment.taskId)!.push(comment);
        });
      }

      const result = data.map(task => ({
        ...task,
        comments: commentsMap.get(task.taskId) || []
      }));

      logger.functionExit('STORAGE', 'getTasksForExport', true, Date.now() - start, { count: result.length });
      return result;
    } catch (error) {
      logger.functionExit('STORAGE', 'getTasksForExport', false, Date.now() - start, error);
      throw error;
    }
  }

  async getTask(id: number): Promise<Task | undefined> {
    const [task] = await db.select().from(tasks).where(eq(tasks.taskId, id));
    return task;
  }

  async createTask(task: InsertTask): Promise<Task> {
    const [newTask] = await db.insert(tasks).values(task).returning();
    return newTask;
  }

  async updateTask(id: number, task: Partial<InsertTask>): Promise<Task | undefined> {
    const [updated] = await db.update(tasks).set({ ...task, updatedAt: new Date() }).where(eq(tasks.taskId, id)).returning();
    return updated;
  }

  async deleteTask(id: number): Promise<void> {
    await db.delete(tasks).where(eq(tasks.taskId, id));
  }

  // Comments
  async getComments(taskId: number): Promise<TaskComment[]> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getComments', { taskId });
    try {
      const result = await db.select().from(taskComments).where(eq(taskComments.taskId, taskId)).orderBy(desc(taskComments.createdAt));
      logger.functionExit('STORAGE', 'getComments', true, Date.now() - start, { count: result.length });
      return result;
    } catch (error) {
      logger.functionExit('STORAGE', 'getComments', false, Date.now() - start, error);
      throw error;
    }
  }

  async createComment(comment: InsertTaskComment): Promise<TaskComment> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'createComment', { taskId: comment.taskId });
    try {
      const [newComment] = await db.insert(taskComments).values(comment).returning();
      logger.functionExit('STORAGE', 'createComment', true, Date.now() - start, { commentId: newComment.commentId });
      return newComment;
    } catch (error) {
      logger.functionExit('STORAGE', 'createComment', false, Date.now() - start, error);
      throw error;
    }
  }

  // Dashboard
  async getDashboardStats(): Promise<any> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getDashboardStats', {});
    try {
      // 1. Releases this week
      // Simple mock-ish calculation using current date logic in SQL or JS
      const now = new Date();
      const startOfWeek = new Date(now.setDate(now.getDate() - now.getDay()));
      const endOfWeek = new Date(now.setDate(now.getDate() - now.getDay() + 6));
      
      // We'll just fetch all releases and filter or rely on frontend? Better to aggregate.
      // For "Releases this week":
      const [releases] = await db.select({ count: count() })
        .from(tasks)
        .where(and(gte(tasks.releaseDate, startOfWeek.toISOString()), lte(tasks.releaseDate, endOfWeek.toISOString())));

      // 2. Tasks by Person
      const byPerson = await db.select({ 
          email: tasks.assignedTo,
          fullName: users.fullName,
          value: count() 
        })
        .from(tasks)
        .leftJoin(users, eq(tasks.assignedTo, users.email))
        .groupBy(tasks.assignedTo, users.fullName);

      // 3. Tasks by Status
      const byStatus = await db.select({ name: tasks.taskStatus, value: count() })
        .from(tasks)
        .groupBy(tasks.taskStatus);

      // 4. Tasks by Priority
      const byPriority = await db.select({ name: tasks.priority, value: count() })
        .from(tasks)
        .groupBy(tasks.priority);

      const result = {
        releasesThisWeek: Number(releases.count),
        tasksByPerson: byPerson.map(p => ({ name: p.fullName || p.email || 'Unassigned', value: Number(p.value) })),
        tasksByStatus: byStatus.map(s => ({ name: s.name || 'Unknown', value: Number(s.value) })),
        tasksByPriority: byPriority.map(p => ({ name: p.name || 'None', value: Number(p.value) })),
      };
      logger.functionExit('STORAGE', 'getDashboardStats', true, Date.now() - start, { releasesThisWeek: result.releasesThisWeek });
      return result;
    } catch (error) {
      logger.functionExit('STORAGE', 'getDashboardStats', false, Date.now() - start, error);
      throw error;
    }
  }

  // Audit
  async getAuditLogs(page: number, limit: number, filters?: any): Promise<{ data: AuditLog[]; total: number }> {
    const offset = (page - 1) * limit;
    let query = db.select().from(auditLogs);
    
    const conditions = [];
    if (filters?.entityType) conditions.push(eq(auditLogs.entityType, filters.entityType));
    if (filters?.entityId) conditions.push(eq(auditLogs.entityId, Number(filters.entityId)));

    if (conditions.length > 0) {
      // @ts-ignore
      query.where(and(...conditions));
    }

    // @ts-ignore
    const data = await query.limit(limit).offset(offset).orderBy(desc(auditLogs.changedAt));

    // Total
    let countQuery = db.select({ count: count() }).from(auditLogs);
    if (conditions.length > 0) {
      // @ts-ignore
      countQuery.where(and(...conditions));
    }
    const [totalRes] = await countQuery;

    return { data, total: Number(totalRes.count) };
  }

  async createAuditLog(log: InsertAuditLog): Promise<AuditLog> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'createAuditLog', { entityType: log.entityType, entityId: log.entityId });
    try {
      const [newLog] = await db.insert(auditLogs).values(log).returning();
      logger.functionExit('STORAGE', 'createAuditLog', true, Date.now() - start, { auditId: newLog.auditId });
      return newLog;
    } catch (error) {
      logger.functionExit('STORAGE', 'createAuditLog', false, Date.now() - start, error);
      throw error;
    }
  }

  // Attachments
  async getAttachments(projectId: number): Promise<ProjectAttachment[]> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getAttachments', { projectId });
    try {
      const result = await db.select().from(projectAttachments).where(eq(projectAttachments.projectId, projectId)).orderBy(desc(projectAttachments.uploadedAt));
      logger.functionExit('STORAGE', 'getAttachments', true, Date.now() - start, { count: result.length });
      return result;
    } catch (error) {
      logger.functionExit('STORAGE', 'getAttachments', false, Date.now() - start, error);
      throw error;
    }
  }

  async createAttachment(attachment: InsertProjectAttachment): Promise<ProjectAttachment> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'createAttachment', { projectId: attachment.projectId, fileName: attachment.fileName });
    try {
      const [newAttachment] = await db.insert(projectAttachments).values(attachment).returning();
      logger.functionExit('STORAGE', 'createAttachment', true, Date.now() - start, { attachmentId: newAttachment.attachmentId });
      return newAttachment;
    } catch (error) {
      logger.functionExit('STORAGE', 'createAttachment', false, Date.now() - start, error);
      throw error;
    }
  }

  async getAttachment(id: number): Promise<ProjectAttachment | undefined> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'getAttachment', { id });
    try {
      const [attachment] = await db.select().from(projectAttachments).where(eq(projectAttachments.attachmentId, id));
      logger.functionExit('STORAGE', 'getAttachment', true, Date.now() - start, { found: !!attachment, attachmentId: attachment?.attachmentId });
      return attachment;
    } catch (error) {
      logger.functionExit('STORAGE', 'getAttachment', false, Date.now() - start, error);
      throw error;
    }
  }

  async deleteAttachment(id: number): Promise<void> {
    const start = Date.now();
    logger.functionEntry('STORAGE', 'deleteAttachment', { id });
    try {
      await db.delete(projectAttachments).where(eq(projectAttachments.attachmentId, id));
      logger.functionExit('STORAGE', 'deleteAttachment', true, Date.now() - start);
    } catch (error) {
      logger.functionExit('STORAGE', 'deleteAttachment', false, Date.now() - start, error);
      throw error;
    }
  }

  // Task Watchers
  async getTaskWatchers(taskId: number): Promise<(TaskWatcher & { user: User })[]> {
    const result = await db.select({
      id: taskWatchers.id,
      taskId: taskWatchers.taskId,
      userId: taskWatchers.userId,
      createdAt: taskWatchers.createdAt,
      user: users,
    })
    .from(taskWatchers)
    .innerJoin(users, eq(taskWatchers.userId, users.userId))
    .where(eq(taskWatchers.taskId, taskId));
    
    return result.map(r => ({
      id: r.id,
      taskId: r.taskId,
      userId: r.userId,
      createdAt: r.createdAt,
      user: r.user,
    }));
  }

  async isWatching(taskId: number, userId: number): Promise<boolean> {
    const [result] = await db.select().from(taskWatchers)
      .where(and(eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, userId)));
    return !!result;
  }

  async addWatcher(taskId: number, userId: number): Promise<TaskWatcher> {
    const [watcher] = await db.insert(taskWatchers).values({ taskId, userId }).returning();
    return watcher;
  }

  async removeWatcher(taskId: number, userId: number): Promise<void> {
    await db.delete(taskWatchers).where(and(eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, userId)));
  }

  // Task Events
  async createTaskEvent(event: InsertTaskEvent): Promise<TaskEvent> {
    const [newEvent] = await db.insert(taskEvents).values(event).returning();
    return newEvent;
  }

  async getTaskEvents(taskId: number): Promise<TaskEvent[]> {
    return db.select().from(taskEvents).where(eq(taskEvents.taskId, taskId)).orderBy(desc(taskEvents.createdAt));
  }
}

export const storage = new DatabaseStorage();
