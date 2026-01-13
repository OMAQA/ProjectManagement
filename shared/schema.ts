
import { pgTable, text, serial, integer, boolean, timestamp, varchar, date, uniqueIndex, unique } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// ==========================================
// DATA MODEL (Matching MSSQL Spec)
// ==========================================

// 1. Users
export const users = pgTable("users", {
  userId: serial("user_id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  fullName: varchar("full_name", { length: 255 }).notNull(),
  authSource: varchar("auth_source", { length: 20 }).notNull(), // 'LOCAL' | 'LDAP'
  passwordHash: varchar("password_hash", { length: 255 }), // NULL for LDAP
  isActive: boolean("is_active").notNull().default(true),
  primaryColor: varchar("primary_color", { length: 20 }).default("#3b82f6"),
  secondaryColor: varchar("secondary_color", { length: 20 }).default("#6366f1"),
  themeMode: varchar("theme_mode", { length: 10 }).default("light"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastLoginAt: timestamp("last_login_at"),
});

// 2. Banks
export const banks = pgTable("banks", {
  bankId: serial("bank_id").primaryKey(),
  bankName: varchar("bank_name", { length: 100 }).notNull().unique(),
  bugTrackerUrl: varchar("bug_tracker_url", { length: 500 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 3. Projects
export const projects = pgTable("projects", {
  projId: serial("proj_id").primaryKey(),
  bankId: integer("bank_id").notNull().references(() => banks.bankId, { onDelete: 'cascade' }),
  projectName: varchar("project_name", { length: 200 }).notNull(),
  pafCode: varchar("paf_code", { length: 100 }), // Nullable
  projectType: varchar("project_type", { length: 20 }).notNull().default('PAF'), // 'PAF' or 'SUPPORT'
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  // One PAF code per bank (PAF projects only) - approximate logic via unique index on bank_id + paf_code
  // Note: Drizzle definition for partial unique index might need raw SQL or specific driver support, 
  // but we will enforce logic in API for complex conditional uniqueness.
  // Standard unique index for bank_id + paf_code where paf_code is not null:
  uniquePaf: uniqueIndex("uq_projects_bank_paf").on(t.bankId, t.pafCode),
}));

// 4. Tasks
export const tasks = pgTable("tasks", {
  taskId: serial("task_id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.projId, { onDelete: 'cascade' }),
  taskDescription: text("task_description").notNull(),
  assignedTo: varchar("assigned_to", { length: 100 }), // Stores email or name as per spec
  appReceivedDate: date("app_received_date"),
  startDate: date("start_date"),
  dueDate: date("due_date"),
  releaseDate: date("release_date"),
  priority: varchar("priority", { length: 20 }), // Low, Medium, High, Critical
  taskStatus: varchar("task_status", { length: 30 }), // Open, In Progress, On Hold, Completed
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 5. Task Comments
export const taskComments = pgTable("task_comments", {
  commentId: serial("comment_id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.taskId, { onDelete: 'cascade' }),
  commentText: text("comment_text").notNull(),
  commentedBy: varchar("commented_by", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 6. Project Attachments
export const projectAttachments = pgTable("project_attachments", {
  attachmentId: serial("attachment_id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.projId, { onDelete: 'cascade' }),
  fileName: varchar("file_name", { length: 500 }).notNull(),
  fileType: varchar("file_type", { length: 255 }).notNull(),
  fileSize: integer("file_size").notNull(),
  storagePath: varchar("storage_path", { length: 500 }).notNull(),
  uploadedBy: varchar("uploaded_by", { length: 100 }).notNull(),
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
});

// 7. Audit Logs
export const auditLogs = pgTable("audit_logs", {
  auditId: serial("audit_id").primaryKey(),
  entityType: varchar("entity_type", { length: 50 }).notNull(), // 'BANK', 'PROJECT', 'TASK'
  entityId: integer("entity_id").notNull(),
  fieldName: varchar("field_name", { length: 100 }).notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  changedBy: varchar("changed_by", { length: 100 }),
  changedAt: timestamp("changed_at").defaultNow().notNull(),
});

// 8. Task Watchers (Jira-style watch feature)
export const taskWatchers = pgTable("task_watchers", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.taskId, { onDelete: 'cascade' }),
  userId: integer("user_id").notNull().references(() => users.userId, { onDelete: 'cascade' }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  uniqueWatcher: unique("uq_task_watcher").on(t.taskId, t.userId),
}));

// 9. Task Events (for notification tracking)
export const taskEvents = pgTable("task_events", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.taskId, { onDelete: 'cascade' }),
  eventType: varchar("event_type", { length: 50 }).notNull(), // 'status_changed', 'priority_changed', 'description_changed', 'comment_added'
  oldValue: text("old_value"),
  newValue: text("new_value"),
  changedByUserId: integer("changed_by_user_id").notNull().references(() => users.userId),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ==========================================
// RELATIONS
// ==========================================
export const banksRelations = relations(banks, ({ many }) => ({
  projects: many(projects),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  bank: one(banks, { fields: [projects.bankId], references: [banks.bankId] }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, { fields: [tasks.projectId], references: [projects.projId] }),
  comments: many(taskComments),
}));

export const taskCommentsRelations = relations(taskComments, ({ one }) => ({
  task: one(tasks, { fields: [taskComments.taskId], references: [tasks.taskId] }),
}));

export const taskWatchersRelations = relations(taskWatchers, ({ one }) => ({
  task: one(tasks, { fields: [taskWatchers.taskId], references: [tasks.taskId] }),
  user: one(users, { fields: [taskWatchers.userId], references: [users.userId] }),
}));

export const taskEventsRelations = relations(taskEvents, ({ one }) => ({
  task: one(tasks, { fields: [taskEvents.taskId], references: [tasks.taskId] }),
  changedBy: one(users, { fields: [taskEvents.changedByUserId], references: [users.userId] }),
}));

// ==========================================
// ZOD SCHEMAS
// ==========================================
export const insertUserSchema = createInsertSchema(users).omit({ userId: true, createdAt: true, lastLoginAt: true });
export const insertBankSchema = createInsertSchema(banks).omit({ bankId: true, createdAt: true }).extend({
  bugTrackerUrl: z.string().url("Must be a valid URL").optional().nullable().or(z.literal("")),
});
export const insertProjectSchema = createInsertSchema(projects).omit({ projId: true, createdAt: true });
export const insertTaskSchema = createInsertSchema(tasks).omit({ taskId: true, createdAt: true, updatedAt: true });
export const insertCommentSchema = createInsertSchema(taskComments).omit({ commentId: true, createdAt: true });
export const insertAuditLogSchema = createInsertSchema(auditLogs).omit({ auditId: true, changedAt: true });
export const insertTaskWatcherSchema = createInsertSchema(taskWatchers).omit({ id: true, createdAt: true });
export const insertTaskEventSchema = createInsertSchema(taskEvents).omit({ id: true, createdAt: true });

// ==========================================
// TYPES
// ==========================================
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Bank = typeof banks.$inferSelect;
export type InsertBank = z.infer<typeof insertBankSchema>;

export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;

export type Task = typeof tasks.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;

export type TaskComment = typeof taskComments.$inferSelect;
export type InsertTaskComment = z.infer<typeof insertCommentSchema>;

export type ProjectAttachment = typeof projectAttachments.$inferSelect;
export const insertProjectAttachmentSchema = createInsertSchema(projectAttachments).omit({ attachmentId: true, uploadedAt: true });
export type InsertProjectAttachment = z.infer<typeof insertProjectAttachmentSchema>;

export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;

export type TaskWatcher = typeof taskWatchers.$inferSelect;
export type InsertTaskWatcher = z.infer<typeof insertTaskWatcherSchema>;

export type TaskEvent = typeof taskEvents.$inferSelect;
export type InsertTaskEvent = z.infer<typeof insertTaskEventSchema>;

// Auth Config Type
export type AuthConfig = {
  authMode: 'LOCAL' | 'LDAP';
};

// Dashboard Stats Type
export type DashboardStats = {
  releasesThisWeek: number;
  tasksByPerson: { name: string; value: number }[];
  tasksByStatus: { name: string; value: number }[];
  tasksByPriority: { name: string; value: number }[];
};

// Extended types for API responses
export type BankWithCounts = Bank & { projectsCount: number; tasksCount: number };
export type ProjectWithCounts = Project & { tasksCount: number; bankName?: string };
