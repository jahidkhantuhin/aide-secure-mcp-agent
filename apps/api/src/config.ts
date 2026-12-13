import { z } from 'zod';
import { mastodonOrigin } from '@aide/mcp-social/mastodon';
import { approvalNotificationSchema } from './approval-notifications.js';

export const configSchema = z
  .object({
    ...approvalNotificationSchema.shape,
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .default('http://localhost:3000'),
    MONGODB_URI: z
      .url({ protocol: /^mongodb(?:\+srv)?$/ })
      .default('mongodb://localhost:27027/aide?replicaSet=rs0'),
    REDIS_URL: z
      .url({ protocol: /^rediss?$/ })
      .default('redis://localhost:6389'),
    AIDE_SESSION_SECRET: z.string().min(32).optional(),
    AIDE_MORNING_BRIEF_ENABLED: z.enum(['true', 'false']).default('false'),
    AIDE_UNDO_SECONDS: z.coerce.number().int().min(1).max(120).default(10),
    AIDE_LLM_PROVIDER: z.enum(['mock', 'gemini', 'ollama']).optional(),
    AIDE_MODEL: z.string().min(1).optional(),
    AIDE_INPUT_USD_PER_MILLION_TOKENS: z.coerce
      .number()
      .min(0)
      .max(1_000_000)
      .optional(),
    AIDE_OUTPUT_USD_PER_MILLION_TOKENS: z.coerce
      .number()
      .min(0)
      .max(1_000_000)
      .optional(),
    AIDE_OTLP_TRACES_URL: z.url({ protocol: /^https?$/ }).optional(),
    GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
    AIDE_GOOGLE_CALENDAR_ENABLED: z.enum(['true', 'false']).default('false'),
    AIDE_GOOGLE_GMAIL_ENABLED: z.enum(['true', 'false']).default('false'),
    AIDE_GOOGLE_WRITES_ENABLED: z.enum(['true', 'false']).default('false'),
    AIDE_GOOGLE_OAUTH_CLIENT_ID: z.string().min(1).optional(),
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: z.string().min(1).optional(),
    AIDE_GOOGLE_TOKEN_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/)
      .optional(),
    AIDE_MCP_ISSUER: z.url({ protocol: /^https$/ }).optional(),
    AIDE_MCP_JWKS_URL: z.url({ protocol: /^https$/ }).optional(),
    AIDE_MCP_ORIGIN: z.url({ protocol: /^https$/ }).optional(),
    AIDE_MCP_GOOGLE_SUBJECT: z.string().min(1).max(255).optional(),
    AIDE_MCP_APPROVALS_SUBJECT: z.string().min(1).max(255).optional(),
    AIDE_SEARCH_PROVIDER: z.enum(['stub', 'brave', 'tavily']).default('stub'),
    AIDE_BRAVE_SEARCH_API_KEY: z.string().min(1).optional(),
    AIDE_TAVILY_SEARCH_API_KEY: z.string().trim().min(1).optional(),
    AIDE_LIVE_WEB_FETCH: z.enum(['true', 'false']).default('false'),
    AIDE_MASTODON_TEST_ENABLED: z.enum(['true', 'false']).default('false'),
    AIDE_MASTODON_TEST_ORIGIN: mastodonOrigin.optional(),
    AIDE_MASTODON_TEST_ACCOUNT_ID: z
      .string()
      .regex(/^\d{1,40}$/)
      .optional(),
    AIDE_MASTODON_TEST_TOKEN: z.string().min(1).optional(),
    OLLAMA_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .default('http://127.0.0.1:11434/v1'),
    SANDBOX_PUBLIC: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SANDBOX_GLOBAL_REQUESTS_PER_MINUTE: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .default(300),
    SANDBOX_GLOBAL_TOKEN_BUDGET_PER_HOUR: z.coerce
      .number()
      .int()
      .min(0)
      .max(10000000)
      .default(100000),
    SANDBOX_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(604800)
      .default(60 * 60),
    SANDBOX_REQUESTS_PER_MINUTE: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(30),
    SANDBOX_TOKEN_BUDGET: z.coerce
      .number()
      .int()
      .min(0)
      .max(1000000)
      .default(10000),
  })
  .refine(
    (config) =>
      (config.AIDE_TELEGRAM_APPROVALS_ENABLED === 'false' &&
        config.AIDE_WHATSAPP_APPROVALS_ENABLED === 'false') ||
      (!config.SANDBOX_PUBLIC &&
        config.AIDE_SESSION_SECRET &&
        new URL(config.WEB_ORIGIN).protocol === 'https:' &&
        (config.AIDE_TELEGRAM_APPROVALS_ENABLED === 'false' ||
          (config.AIDE_TELEGRAM_BOT_TOKEN && config.AIDE_TELEGRAM_CHAT_ID)) &&
        (config.AIDE_WHATSAPP_APPROVALS_ENABLED === 'false' ||
          (config.AIDE_WHATSAPP_ACCESS_TOKEN &&
            config.AIDE_WHATSAPP_PHONE_NUMBER_ID &&
            config.AIDE_WHATSAPP_RECIPIENT &&
            config.AIDE_WHATSAPP_GRAPH_VERSION &&
            config.AIDE_WHATSAPP_APPROVAL_TEMPLATE))),
    {
      path: ['WEB_ORIGIN'],
      message:
        'Live approval notifications require a private HTTPS instance, owner auth and channel credentials.',
    },
  )
  .refine(
    (config) =>
      config.AIDE_MASTODON_TEST_ENABLED !== 'true' ||
      Boolean(
        !config.SANDBOX_PUBLIC &&
        config.AIDE_SESSION_SECRET &&
        config.AIDE_MASTODON_TEST_ORIGIN &&
        config.AIDE_MASTODON_TEST_ACCOUNT_ID &&
        config.AIDE_MASTODON_TEST_TOKEN,
      ),
    {
      path: ['AIDE_MASTODON_TEST_ENABLED'],
      message:
        'Live social requires owner auth, a private instance, and Mastodon test account credentials.',
    },
  )
  .refine(
    (config) =>
      (config.AIDE_SEARCH_PROVIDER !== 'brave' ||
        Boolean(config.AIDE_BRAVE_SEARCH_API_KEY)) &&
      (config.AIDE_SEARCH_PROVIDER !== 'tavily' ||
        Boolean(config.AIDE_TAVILY_SEARCH_API_KEY)) &&
      (!config.SANDBOX_PUBLIC ||
        (config.AIDE_SEARCH_PROVIDER === 'stub' &&
          config.AIDE_LIVE_WEB_FETCH === 'false')),
    {
      path: ['AIDE_SEARCH_PROVIDER'],
      message:
        'Live research requires a private instance and an API key for the selected provider.',
    },
  )
  .refine(
    (config) =>
      !config.SANDBOX_PUBLIC ||
      ((!config.AIDE_LLM_PROVIDER || config.AIDE_LLM_PROVIDER === 'mock') &&
        !config.GOOGLE_GENERATIVE_AI_API_KEY),
    {
      path: ['SANDBOX_PUBLIC'],
      message:
        'Public sandbox requires the mock provider and no model credentials',
    },
  )
  .refine(
    (config) =>
      (config.AIDE_GOOGLE_CALENDAR_ENABLED !== 'true' &&
        config.AIDE_GOOGLE_GMAIL_ENABLED !== 'true') ||
      (!config.SANDBOX_PUBLIC &&
        config.AIDE_SESSION_SECRET &&
        config.AIDE_GOOGLE_OAUTH_CLIENT_ID &&
        config.AIDE_GOOGLE_OAUTH_CLIENT_SECRET &&
        config.AIDE_GOOGLE_TOKEN_KEY),
    {
      path: ['AIDE_GOOGLE_CALENDAR_ENABLED'],
      message:
        'Google integrations require owner auth, OAuth credentials and a token key, and cannot run in public mode.',
    },
  )
  .refine(
    (config) =>
      !(
        config.AIDE_MCP_ISSUER ||
        config.AIDE_MCP_JWKS_URL ||
        config.AIDE_MCP_ORIGIN
      ) ||
      Boolean(
        config.AIDE_MCP_ISSUER &&
        config.AIDE_MCP_JWKS_URL &&
        config.AIDE_MCP_ORIGIN,
      ),
    {
      path: ['AIDE_MCP_ISSUER'],
      message:
        'Configure the MCP issuer, JWKS URL, and public origin together.',
    },
  );
