import { generateKeyPair, SignJWT } from 'jose';
import { expect, it } from 'vitest';
import {
  createMcpAuthorization,
  createMcpTokenVerifier,
} from '../src/mcp-authorization.js';

it('binds signed tokens to the configured issuer, resource and scope', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const issuer = 'https://issuer.example.test';
  const resource = 'https://mcp.example.test/mcp/calendar';
  const verify = createMcpTokenVerifier(issuer, publicKey);
  const mint = (scope: string, iss = issuer, audience = resource) =>
    new SignJWT({ scope })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(iss)
      .setAudience(audience)
      .setSubject('owner')
      .setIssuedAt()
      .setExpirationTime('2m')
      .sign(privateKey);
  expect(
    await verify(
      await mint('mcp:calendar'),
      resource,
      'mcp:calendar',
      'different-owner',
    ),
  ).toBe('invalid_token');
  expect(
    await verify(await mint('mcp:calendar'), resource, 'mcp:calendar'),
  ).toBe('allowed');
  expect(await verify(await mint('mcp:mail'), resource, 'mcp:calendar')).toBe(
    'insufficient_scope',
  );
  expect(
    await verify(
      await mint('mcp:calendar', 'https://other.example.test'),
      resource,
      'mcp:calendar',
    ),
  ).toBe('invalid_token');
  expect(
    await verify(
      await mint('mcp:calendar', issuer, 'https://other.example.test/mcp'),
      resource,
      'mcp:calendar',
    ),
  ).toBe('invalid_token');
});

it('advertises resource metadata on a missing-token challenge', async () => {
  const resource = createMcpAuthorization({
    issuer: 'https://issuer.example.test',
    jwksUrl: 'https://issuer.example.test/keys',
    origin: 'https://mcp.example.test',
  })('/mcp/mail');
  expect(resource.metadata.resource).toBe('https://mcp.example.test/mcp/mail');
  await expect(resource.authorize(undefined)).resolves.toEqual({
    status: 401,
    challenge:
      'Bearer resource_metadata="https://mcp.example.test/.well-known/oauth-protected-resource/mcp/mail", scope="mcp:mail"',
  });
});
