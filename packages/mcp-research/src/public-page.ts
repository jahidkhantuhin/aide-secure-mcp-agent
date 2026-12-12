import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import ipaddr from 'ipaddr.js';

const maximumBytes = 64 * 1024;
const timeoutMs = 5_000;
type Address = { address: string; family: number };
type Resolver = (host: string) => Promise<Address[]>;

export function sourceUrl(input: string) {
  const url = new URL(input);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes('.') ||
    url.hostname.endsWith('.') ||
    isIP(url.hostname) ||
    url.hostname.endsWith('.localhost') ||
    url.hostname.endsWith('.local')
  )
    throw new Error('Only public HTTPS domain URLs are supported.');
  url.hash = '';
  return url;
}

export async function resolvePublicAddresses(url: URL, resolve: Resolver) {
  const addresses = await resolve(url.hostname);
  if (
    !addresses.length ||
    addresses.some(({ address, family }) => {
      if (
        (family !== 4 && family !== 6) ||
        isIP(address) !== family ||
        address.includes('%')
      )
        return true;
      const parsed = ipaddr.parse(address);
      if (parsed.range() !== 'unicast') return true;
      return (
        parsed instanceof ipaddr.IPv6 &&
        !parsed.match(ipaddr.IPv6.parse('2000::'), 3)
      );
    })
  )
    throw new Error(
      'The host did not exclusively resolve to public addresses.',
    );
  return addresses;
}

export async function fetchPublicPage(input: string) {
  const url = sourceUrl(input);
  const signal = AbortSignal.timeout(timeoutMs);
  const lookupTimer = new AbortController();
  const addresses = await Promise.race([
    resolvePublicAddresses(url, (host) => lookup(host, { all: true })),
    delay(timeoutMs, undefined, {
      ref: false,
      signal: lookupTimer.signal,
    }).then(() => {
      throw new Error('Web lookup timed out.');
    }),
  ]).finally(() => lookupTimer.abort());
  const [target] = addresses;
  return new Promise<string>((resolve, reject) => {
    // Dial the already validated address. TLS and HTTP still use the source domain.
    const request = get(
      {
        hostname: target.address,
        family: target.family,
        servername: url.hostname,
        path: url.pathname + url.search,
        headers: {
          Host: url.host,
          Accept: 'text/html, text/plain',
          'Accept-Encoding': 'identity',
        },
        agent: false,
        signal,
      },
      (response) => {
        const contentType = response.headers['content-type'] ?? '';
        if (
          response.statusCode !== 200 ||
          !/^text\/(?:html|plain)(?:;|$)/i.test(contentType) ||
          (response.headers['content-encoding'] ?? 'identity') !== 'identity' ||
          Number(response.headers['content-length'] ?? 0) > maximumBytes
        ) {
          response.destroy();
          reject(new Error('The page response is unsupported.'));
          return;
        }
        let bytes = 0;
        const chunks: Buffer[] = [];
        response.on('error', reject);
        response.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > maximumBytes)
            response.destroy(new Error('The page exceeds the size limit.'));
          else chunks.push(chunk);
        });
        response.on('end', () =>
          resolve(Buffer.concat(chunks).toString('utf8')),
        );
      },
    );
    request.on('error', reject);
  });
}
