import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { createDatabase } from './db';
import { createApiRouter } from './routes/api';
import { expireStaleRequests } from './services/requestService';

const PORT = Number(process.env.PORT ?? 3001);

export function createApp(dbPath?: string) {
  const db = createDatabase(dbPath);
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use('/api', createApiRouter(db));

  // Ensure unexpected middleware errors (e.g. malformed JSON body) always return JSON rather than HTML 500
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(`[Express Error] ${req.method} ${req.originalUrl}:`, err);
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? ((err as { status: number }).status)
        : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(status).json({ error: message });
  });

  return { app, db };
}

const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('server\\index.ts') ||
    process.argv[1].endsWith('server/index.ts') ||
    process.argv[1].endsWith('server/index.js'));

if (isMain) {
  const { app, db } = createApp();

  // Lightweight periodic expiry sweep every 10 seconds
  const sweepTimer = setInterval(() => {
    try {
      expireStaleRequests(db);
    } catch (err) {
      console.error('Expiry sweep error:', err);
    }
  }, 10_000);

  const server = app.listen(PORT, () => {
    console.log(`Nearby Shared Delivery API running on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    clearInterval(sweepTimer);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
