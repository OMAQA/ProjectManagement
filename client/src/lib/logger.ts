type LogLevel = 'debug' | 'info' | 'warn' | 'error';

class Logger {
  private format(module: string, func: string, stage: string, message: string): string {
    return `[${module}] [${func}] [${stage}] ${message}`;
  }

  debug(module: string, func: string, stage: string, message: string, data?: any) {
    const msg = this.format(module, func, stage, message);
    if (data) console.debug(msg, data);
    else console.debug(msg);
  }

  info(module: string, func: string, stage: string, message: string, data?: any) {
    const msg = this.format(module, func, stage, message);
    if (data) console.log(msg, data);
    else console.log(msg);
  }

  warn(module: string, func: string, stage: string, message: string, data?: any) {
    const msg = this.format(module, func, stage, message);
    if (data) console.warn(msg, data);
    else console.warn(msg);
  }

  error(module: string, func: string, stage: string, message: string, error?: any) {
    const msg = this.format(module, func, stage, message);
    if (error) console.error(msg, error);
    else console.error(msg);
  }
}

export const logger = new Logger();
