import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import 'dotenv/config';
import { logger } from "./logger";
import { randomBytes } from "crypto";

const app = express();
const httpServer = createServer(app);

declare module "express-serve-static-core" {
  interface Request {
    requestId?: string;
    startTime?: number;
  }
}

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  req.requestId = randomBytes(8).toString('hex');
  req.startTime = Date.now();
  next();
});

app.use((req, res, next) => {
  const context = { requestId: req.requestId };
  const queryParams = req.query && Object.keys(req.query).length > 0 ? req.query : undefined;
  const body = req.body && Object.keys(req.body).length > 0 ? req.body : undefined;
  
  logger.info('HTTP', req.method || 'UNKNOWN', 'REQUEST', `${req.method} ${req.path}`, 
    { query: queryParams, body }, context);

  res.on("finish", () => {
    const duration = Date.now() - (req.startTime || 0);
    const responseContext = {
      requestId: req.requestId,
      statusCode: res.statusCode,
      duration
    };
    
    if (req.path.startsWith("/api")) {
      const level = res.statusCode >= 400 ? 'error' : 'info';
      logger[level]('HTTP', req.method || 'UNKNOWN', 'RESPONSE', 
        `${req.method} ${req.path} ${res.statusCode}`, 
        undefined, responseContext);
    }
  });

  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    const context = {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode: status
    };

    logger.error('HTTP', 'ERROR_HANDLER', 'ERROR', `Request failed: ${message}`, err, context);
    res.status(status).json({ message });
  });

  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  const env = process.env.NODE_ENV || "development";
  httpServer.listen(port, () => {
    logger.info('SERVER', 'startup', 'INIT', `Server started on port ${port} in ${env} mode`);
  });  
})();
