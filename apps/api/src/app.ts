import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { z } from 'zod';
import { checkHealth, type Probes } from './health.js';
import { validate } from './validate.js';

const handleError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.status === 400 || error.status === 404 || error.status === 413
      ? (error.status as 400 | 404 | 413)
      : 500;
  if (status === 500) req.log.error({ err: error }, 'Unhandled API error');
  const message = {
    400: 'Invalid request',
    404: 'Not found',
    413: 'Request body too large',
    500: 'Internal server error',
  }[status];
  res.status(status).json({ error: { message, requestId: req.id } });
};

export function createApp(
  probes: Probes,
  webOrigin: string,
  ...routers: Router[]
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    pinoHttp({
      redact: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.query.code',
        'req.query.state',
        'req.query["hub.verify_token"]',
        'res.headers["set-cookie"]',
      ],
      serializers: {
        req(request) {
          const path = request.url?.split('?')[0];
          if (
            path &&
            (/^\/api\/google\/(calendar|gmail)\/callback$/.test(path) ||
              path === '/api/approval-webhooks/whatsapp')
          )
            request.url = path;
          return request;
        },
      },
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: webOrigin }));
  for (const router of routers) app.use(router);
  app.use(express.json({ limit: '32kb' }));
  app.get(
    '/health',
    validate(z.strictObject({}), 'query'),
    async (_req, res) => {
      const health = await checkHealth(probes);
      res
        .set('Cache-Control', 'no-store')
        .status(health.status === 'ok' ? 200 : 503)
        .json(health);
    },
  );
  app.use((_req, _res, next) =>
    next(Object.assign(new Error('Not found'), { status: 404 })),
  );
  app.use(handleError);
  return app;
}
