type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogContext {
  requestId?: string;
  userId?: number;
  email?: string;
  [key: string]: any;
}

class ServerLogger {
  private format(module: string, func: string, stage: string, message: string, context?: LogContext): string {
    const timestamp = new Date().toISOString();
    const ctx = context ? JSON.stringify(context) : '';
    return `${timestamp} [${module}] [${func}] [${stage}] ${message}${ctx ? ' ' + ctx : ''}`;
  }

  private sanitize(data: any): any {
    if (!data || typeof data !== 'object') return data;
    const sanitized: any = Array.isArray(data) ? [] : {};
    for (const [key, value] of Object.entries(data)) {
      const lowerKey = key.toLowerCase();
      if (lowerKey.includes('password') || lowerKey.includes('token') || lowerKey.includes('secret') || lowerKey === 'jwt_secret') {
        sanitized[key] = '***REDACTED***';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitize(value);
      } else {
        sanitized[key] = value;
      }
    }
    return sanitized;
  }

  debug(module: string, func: string, stage: string, message: string, data?: any, context?: LogContext) {
    const sanitized = data ? this.sanitize(data) : undefined;
    const msg = this.format(module, func, stage, message, context);
    if (sanitized) console.debug(msg, sanitized);
    else console.debug(msg);
  }

  info(module: string, func: string, stage: string, message: string, data?: any, context?: LogContext) {
    const sanitized = data ? this.sanitize(data) : undefined;
    const msg = this.format(module, func, stage, message, context);
    if (sanitized) console.log(msg, sanitized);
    else console.log(msg);
  }

  warn(module: string, func: string, stage: string, message: string, data?: any, context?: LogContext) {
    const sanitized = data ? this.sanitize(data) : undefined;
    const msg = this.format(module, func, stage, message, context);
    if (sanitized) console.warn(msg, sanitized);
    else console.warn(msg);
  }

  error(module: string, func: string, stage: string, message: string, error?: any, context?: LogContext) {
    const msg = this.format(module, func, stage, message, context);
    const isDev = process.env.NODE_ENV === 'development';
    if (error) {
      const errorData: any = {
        message: error?.message || String(error),
        name: error?.name,
      };
      if (isDev && error?.stack) {
        errorData.stack = error.stack;
      }
      console.error(msg, errorData);
    } else {
      console.error(msg);
    }
  }

  functionEntry(module: string, func: string, params: any, context?: LogContext) {
    this.debug(module, func, 'ENTRY', 'Function called', params, context);
  }

  functionExit(module: string, func: string, success: boolean, duration: number, result?: any, context?: LogContext) {
    const stage = success ? 'EXIT' : 'EXIT_ERROR';
    const message = success ? `Function completed in ${duration}ms` : `Function failed after ${duration}ms`;
    if (success) {
      this.debug(module, func, stage, message, result ? this.sanitize(result) : undefined, context);
    } else {
      this.error(module, func, stage, message, result, context);
    }
  }
}

export const logger = new ServerLogger();
