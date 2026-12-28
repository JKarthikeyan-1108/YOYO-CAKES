import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import deliveryRouter from './routes/delivery';
import ordersRouter from './routes/orders';
import { isFirebaseAdminConfigured } from './firebaseAdmin';
import { isRazorpayConfigured } from './services/razorpayService';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const app = express();
const PORT = Number(process.env.PORT) || 5000;

const configuredFrontendOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

const defaultAllowedOrigins = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
  'https://yoyocakes-seven.vercel.app',
  ...configuredFrontendOrigins,
];

function isOriginAllowed(origin: string): boolean {
  const normalized = origin.trim().replace(/\/$/, '');
  if (defaultAllowedOrigins.includes(normalized)) {
    return true;
  }
  if (/^https:\/\/yoyo-?cakes[a-z0-9-]*\.vercel\.app$/i.test(normalized)) {
    return true;
  }
  if (process.env.NODE_ENV !== 'production' && normalized.endsWith('.vercel.app')) {
    return true;
  }
  return process.env.NODE_ENV !== 'production';
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no Origin header (health checks, mobile apps, curl, Render probes)
      if (!origin) return callback(null, true);
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

app.use(express.json());

// Request logger (never logs Authorization headers or request bodies containing PII/tokens)
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

function buildHealthPayload() {
  return {
    status: 'healthy',
    service: 'yoyo-cakes-api',
    platform: 'Render',
    environment: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    checks: {
      razorpayConfigured: isRazorpayConfigured(),
      firebaseAdminConfigured: isFirebaseAdminConfigured,
    },
  };
}

// Root & Health check endpoints for Render health probes and uptime monitors
app.get('/', (_req, res) => {
  res.json(buildHealthPayload());
});

app.get('/health', (_req, res) => {
  res.json(buildHealthPayload());
});

app.get('/api/health', (_req, res) => {
  res.json(buildHealthPayload());
});

// Mount Routes
app.use('/api/delivery', deliveryRouter);
app.use('/api/orders', ordersRouter);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'NotFound', message: 'API endpoint not found.' });
});

// Error handling middleware
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server Error]', err?.message || err);
  const status = typeof err?.status === 'number' ? err.status : 500;
  res.status(status).json({
    error: err?.name || 'InternalServerError',
    message:
      process.env.NODE_ENV === 'production' && status >= 500
        ? 'An internal server error occurred.'
        : err?.message || 'An unexpected error occurred.',
  });
});

if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YOYO CAKES Express API listening on 0.0.0.0:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
  });
}

export default app;
