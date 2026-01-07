
import { z } from 'zod';
import { 
  insertUserSchema, insertBankSchema, insertProjectSchema, insertTaskSchema, insertCommentSchema, 
  users, banks, projects, tasks, taskComments, auditLogs 
} from './schema';

// ==========================================
// ERROR SCHEMAS
// ==========================================
export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  notFound: z.object({
    message: z.string(),
  }),
  unauthorized: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

// ==========================================
// API CONTRACT
// ==========================================
export const api = {
  auth: {
    config: {
      method: 'GET' as const,
      path: '/api/auth/config',
      responses: {
        200: z.object({ authMode: z.enum(['LOCAL', 'LDAP']) }),
      },
    },
    login: {
      method: 'POST' as const,
      path: '/api/auth/login',
      input: z.object({
        email: z.string().email(),
        password: z.string(),
      }),
      responses: {
        200: z.object({ 
          token: z.string(),
          user: z.custom<typeof users.$inferSelect>()
        }),
        401: errorSchemas.unauthorized,
      },
    },
    signup: {
      method: 'POST' as const,
      path: '/api/auth/signup',
      input: z.object({
        email: z.string().email(),
        password: z.string().min(6),
        fullName: z.string(),
      }),
      responses: {
        201: z.custom<typeof users.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
    me: {
      method: 'GET' as const,
      path: '/api/auth/me',
      responses: {
        200: z.custom<typeof users.$inferSelect>(),
        401: errorSchemas.unauthorized,
      },
    },
  },
  users: {
    list: {
      method: 'GET' as const,
      path: '/api/users',
      responses: {
        200: z.array(z.custom<typeof users.$inferSelect>()),
      },
    },
  },
  banks: {
    list: {
      method: 'GET' as const,
      path: '/api/banks',
      input: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
      }).optional(),
      responses: {
        200: z.object({
          data: z.array(z.custom<typeof banks.$inferSelect & { projectsCount: number; tasksCount: number }>()),
          total: z.number(),
          page: z.number(),
          limit: z.number(),
        }),
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/banks/:id',
      responses: {
        200: z.custom<typeof banks.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/banks',
      input: insertBankSchema,
      responses: {
        201: z.custom<typeof banks.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/banks/:id',
      input: insertBankSchema.partial(),
      responses: {
        200: z.custom<typeof banks.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/banks/:id',
      responses: {
        204: z.void(),
        404: errorSchemas.notFound,
      },
    },
  },
  projects: {
    list: {
      method: 'GET' as const,
      path: '/api/projects',
      input: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
        bankId: z.string().optional(),
      }).optional(),
      responses: {
        200: z.object({
          data: z.array(z.custom<typeof projects.$inferSelect & { tasksCount: number; bankName?: string }>()),
          total: z.number(),
          page: z.number(),
          limit: z.number(),
        }),
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/projects/:id',
      responses: {
        200: z.custom<typeof projects.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/projects',
      input: insertProjectSchema,
      responses: {
        201: z.custom<typeof projects.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/projects/:id',
      input: insertProjectSchema.partial(),
      responses: {
        200: z.custom<typeof projects.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/projects/:id',
      responses: {
        204: z.void(),
        404: errorSchemas.notFound,
      },
    },
  },
  tasks: {
    list: {
      method: 'GET' as const,
      path: '/api/tasks',
      input: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
        priority: z.string().optional(),
        status: z.string().optional(),
        projectId: z.string().optional(),
        bankId: z.string().optional(),
        assignedTo: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      }).optional(),
      responses: {
        200: z.object({
          data: z.array(z.custom<typeof tasks.$inferSelect & { projectName?: string; bankName?: string; commentCount: number }>()),
          total: z.number(),
          page: z.number(),
          limit: z.number(),
        }),
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/tasks/:id',
      responses: {
        200: z.custom<typeof tasks.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/tasks',
      input: insertTaskSchema,
      responses: {
        201: z.custom<typeof tasks.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/tasks/:id',
      input: insertTaskSchema.partial(),
      responses: {
        200: z.custom<typeof tasks.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/tasks/:id',
      responses: {
        204: z.void(),
        404: errorSchemas.notFound,
      },
    },
  },
  comments: {
    list: {
      method: 'GET' as const,
      path: '/api/tasks/:taskId/comments',
      responses: {
        200: z.array(z.custom<typeof taskComments.$inferSelect>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/tasks/:taskId/comments',
      input: z.object({
        commentText: z.string(),
      }),
      responses: {
        201: z.custom<typeof taskComments.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
  },
  dashboard: {
    stats: {
      method: 'GET' as const,
      path: '/api/dashboard/stats',
      responses: {
        200: z.object({
          releasesThisWeek: z.number(),
          tasksByPerson: z.array(z.object({ name: z.string(), value: z.number() })),
          tasksByStatus: z.array(z.object({ name: z.string(), value: z.number() })),
          tasksByPriority: z.array(z.object({ name: z.string(), value: z.number() })),
        }),
      },
    },
  },
  audit: {
    list: {
      method: 'GET' as const,
      path: '/api/audit',
      input: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
        entityType: z.string().optional(),
        entityId: z.string().optional(),
      }).optional(),
      responses: {
        200: z.object({
          data: z.array(z.custom<typeof auditLogs.$inferSelect>()),
          total: z.number(),
          page: z.number(),
          limit: z.number(),
        }),
      },
    },
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
