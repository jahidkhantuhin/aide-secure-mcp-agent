import { createRemoteJWKSet, jwtVerify } from 'jose';

export type McpAuthorization = {
  issuer: string;
  jwksUrl: string;
  origin: string;
};

export function createMcpTokenVerifier(
  issuer: string,
  keys: Parameters<typeof jwtVerify>[1],
) {
  return async (
    token: string,
    resource: string,
    scope: string,
    subject?: string,
  ) => {
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer,
        audience: resource,
        subject,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat', 'sub'],
      });
      return typeof payload.scope === 'string' &&
        payload.scope.split(/\s+/).includes(scope)
        ? 'allowed'
        : 'insufficient_scope';
    } catch {
      return 'invalid_token';
    }
  };
}

export function createMcpAuthorization(settings: McpAuthorization) {
  const keys = createRemoteJWKSet(new URL(settings.jwksUrl), {
    timeoutDuration: 3000,
  });
  const verify = createMcpTokenVerifier(settings.issuer, keys);
  return (path: string, subject?: string) => {
    const resource = new URL(path, settings.origin).href;
    const metadataPath = '/.well-known/oauth-protected-resource' + path;
    const metadataUrl = new URL(metadataPath, settings.origin).href;
    const scope = path.endsWith('/calendar') ? 'mcp:calendar' : 'mcp:mail';
    return {
      metadataPath,
      metadata: {
        resource,
        authorization_servers: [settings.issuer],
        scopes_supported: [scope],
        bearer_methods_supported: ['header'],
      },
      async authorize(header: string | undefined) {
        const token = header?.match(/^Bearer ([A-Za-z0-9._~-]+)$/i)?.[1];
        const outcome = token
          ? await verify(token, resource, scope, subject)
          : 'missing';
        if (outcome === 'allowed') return null;
        const error = outcome === 'missing' ? '' : `, error="${outcome}"`;
        return {
          status: outcome === 'insufficient_scope' ? 403 : 401,
          challenge: `Bearer resource_metadata="${metadataUrl}", scope="${scope}"${error}`,
        };
      },
    };
  };
}
