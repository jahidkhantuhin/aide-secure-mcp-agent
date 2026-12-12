import { createCalendarHandler } from '@aide/mcp-calendar';
import { createMailHandler } from '@aide/mcp-mail';
import { createResearchHandler } from '@aide/mcp-research';
import { createSocialHandler } from '@aide/mcp-social';
import { createUtilitiesHandler } from '@aide/mcp-utils';
import { MockProvider, seedWorld } from '@aide/mock-world';
import {
  localhostHostValidation,
  localhostOriginValidation,
  toNodeHandler,
} from '@modelcontextprotocol/node';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  createMcpAuthorization,
  type McpAuthorization,
} from './mcp-authorization.js';
import type { createGoogleMcpHandlers } from './google-mcp.js';
import type { createApprovalHandler } from '@aide/mcp-approvals';

export function createMcpRoutes(
  settings?: McpAuthorization,
  google?: {
    subject: string;
    handlers: ReturnType<typeof createGoogleMcpHandlers>;
  },
  approvals?: {
    subject: string;
    handler: ReturnType<typeof createApprovalHandler>;
  },
  research?: Parameters<typeof createResearchHandler>[0],
) {
  const router = Router();
  const provider = new MockProvider(seedWorld('local-mcp'));
  const handlers = {
    '/mcp/calendar': createCalendarHandler(provider),
    '/mcp/mail': createMailHandler(provider),
    '/mcp/research': createResearchHandler(research),
    '/mcp/utils': createUtilitiesHandler(),
    '/mcp/social': createSocialHandler(),
    ...(settings && google?.handlers),
    ...(settings && approvals && { '/mcp/approvals': approvals.handler }),
  };
  const validateHost = localhostHostValidation();
  const validateOrigin = localhostOriginValidation();
  const authorization = settings && createMcpAuthorization(settings);

  for (const [path, handler] of Object.entries(handlers)) {
    const serve = toNodeHandler(handler, { maxRequestBodySize: 32 * 1024 });
    const resource = authorization?.(
      path,
      path.startsWith('/mcp/google/')
        ? google?.subject
        : path === '/mcp/approvals'
          ? approvals?.subject
          : undefined,
    );
    if (resource) {
      router.get(resource.metadataPath, (req, res) => {
        if (!validateHost(req, res) || !validateOrigin(req, res)) return;
        res.json(resource.metadata);
      });
    }
    const requestLimit = rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });
    router.all(path, requestLimit, async (req, res) => {
      if (!validateHost(req, res) || !validateOrigin(req, res)) return;
      const denial = await resource?.authorize(req.get('Authorization'));
      if (denial) {
        res.set('WWW-Authenticate', denial.challenge).sendStatus(denial.status);
        return;
      }
      return serve(req, res);
    });
  }

  return {
    router,
    async close() {
      await Promise.all(
        Object.values(handlers).map((handler) => handler.close()),
      );
    },
  };
}
