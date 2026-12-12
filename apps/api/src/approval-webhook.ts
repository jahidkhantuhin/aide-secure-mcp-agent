import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, raw } from 'express';
import { rateLimit } from 'express-rate-limit';

function matches(value: string, expected: string) {
  const actual = Buffer.from(value);
  const target = Buffer.from(expected);
  return actual.length === target.length && timingSafeEqual(actual, target);
}

export function createApprovalWebhook(verifyToken: string, appSecret: string) {
  const router = Router();
  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );
  router.get('/', (req, res) => {
    const {
      'hub.mode': mode,
      'hub.verify_token': token,
      'hub.challenge': challenge,
    } = req.query;
    if (
      mode !== 'subscribe' ||
      typeof token !== 'string' ||
      !matches(token, verifyToken) ||
      typeof challenge !== 'string' ||
      !/^\d{1,32}$/.test(challenge)
    ) {
      res.sendStatus(403);
      return;
    }
    res.type('text/plain').send(challenge);
  });
  router.post(
    '/',
    raw({ type: 'application/json', limit: '64kb', inflate: false }),
    (req, res) => {
      const signature = req.get('x-hub-signature-256') ?? '';
      if (
        !Buffer.isBuffer(req.body) ||
        !matches(
          signature,
          'sha256=' +
            createHmac('sha256', appSecret).update(req.body).digest('hex'),
        )
      ) {
        res.sendStatus(403);
        return;
      }
      // Delivery callbacks never mutate approval state.
      res.sendStatus(200);
    },
  );
  return router;
}
