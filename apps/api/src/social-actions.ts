import { checkSocialEgress } from '@aide/guard/egress';
import type { Approval } from '@aide/shared/approval';
import { createMastodonTestAccount } from '@aide/mcp-social/mastodon';
import type { z } from 'zod';
import { configSchema } from './config.js';

export function createSocialActions(
  config: z.infer<typeof configSchema>,
  request: typeof fetch = fetch,
) {
  const {
    AIDE_MASTODON_TEST_ORIGIN: origin,
    AIDE_MASTODON_TEST_ACCOUNT_ID: accountId,
    AIDE_MASTODON_TEST_TOKEN: token,
  } = config;
  const provider =
    !config.SANDBOX_PUBLIC &&
    config.AIDE_MASTODON_TEST_ENABLED === 'true' &&
    origin &&
    accountId &&
    token
      ? createMastodonTestAccount({ origin, accountId, token }, request)
      : null;
  async function preview(text: string) {
    if (!provider) throw new Error('Live social is disabled.');
    if (
      checkSocialEgress(text).outcome === 'deny' ||
      text.normalize('NFKC').includes('@')
    )
      throw new Error('This draft cannot be posted to the test account.');
    return provider.identify();
  }
  return {
    preview,
    async execute(item: Approval) {
      if (
        !provider ||
        item.action.tool !== 'publish_social' ||
        item.action.provider !== 'mastodon' ||
        !item.preview.social
      )
        throw new Error('Missing approved Mastodon action.');
      if (checkSocialEgress(item.action.content.text).outcome === 'deny')
        throw new Error('Egress denied this post.');
      await provider.publish(
        item.action.content.text,
        item._id,
        item.preview.social,
      );
    },
  };
}

export function makeSocialWorkerExecutor(env: NodeJS.ProcessEnv) {
  return createSocialActions(configSchema.parse(env)).execute;
}
