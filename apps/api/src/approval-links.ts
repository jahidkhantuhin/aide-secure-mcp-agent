import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const claimsSchema = z.tuple([
  z.uuid(),
  z.string().min(1),
  z.int().nonnegative(),
  z.int().positive(),
]);
export const approvalLinkLifetime = 5 * 60_000;
export const approvalLinkToken = z
  .string()
  .max(2048)
  .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);

export function createApprovalLinks(secret: string, clock = Date.now) {
  const sign = (payload: string) =>
    createHmac('sha256', secret)
      .update('aide-approval-link-v1:')
      .update(payload)
      .digest('base64url');
  return {
    issue(approval: { _id: string; ownerId: string; version: number }) {
      const expiresAt = clock() + approvalLinkLifetime;
      const payload = Buffer.from(
        JSON.stringify([
          approval._id,
          approval.ownerId,
          approval.version,
          expiresAt,
        ]),
      ).toString('base64url');
      return {
        token: payload + '.' + sign(payload),
        expiresAt: new Date(expiresAt),
      };
    },
    verify(token: string, ownerId: string) {
      if (!approvalLinkToken.safeParse(token).success) return null;
      const [payload, signature] = token.split('.');
      if (!timingSafeEqual(Buffer.from(sign(payload)), Buffer.from(signature)))
        return null;
      try {
        const [id, owner, version, expiresAt] = claimsSchema.parse(
          JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
        );
        return owner === ownerId && expiresAt > clock()
          ? { id, version, expiresAt }
          : null;
      } catch {
        return null;
      }
    },
  };
}
