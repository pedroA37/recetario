import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

// Descarga protegida contra SSRF (ESPECIFICACION.md CU06 y §9).

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) blocked.addSubnet(net, prefix, 'ipv6');

/** IPs privadas, loopback, link-local (incluye metadata 169.254.169.254), multicast y reservadas. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family !== 6) return true;
  // IPv4 escrita como IPv6 (::ffff:127.0.0.1 o ::ffff:7f00:1): se evalúa como IPv4.
  const mapped = /^(?:0{0,4}:){0,5}:?ffff:(.+)$/i.exec(address)?.[1];
  if (mapped) {
    if (isIP(mapped) === 4) return blocked.check(mapped, 'ipv4');
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(mapped);
    if (!hex) return true;
    const [hi, lo] = [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16)];
    return blocked.check(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`, 'ipv4');
  }
  return blocked.check(address, 'ipv6');
}

export class BlockedUrlError extends Error {}
export class FetchFailedError extends Error {}

export interface SafeFetchOptions {
  readonly maxBytes: number;
  readonly timeoutMs?: number;
  readonly maxRedirects?: number;
  readonly accept?: string;
  /** Solo para tests: resolución DNS y regla de bloqueo. */
  readonly resolve?: typeof dnsLookup;
  readonly isBlocked?: (address: string) => boolean;
  readonly allowAnyPort?: boolean;
}

export interface SafeResponse {
  readonly url: string;
  readonly contentType: string;
  readonly body: Buffer;
}

function checkUrl(raw: string, allowAnyPort: boolean): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError('URL inválida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedUrlError('Solo http o https');
  if (url.username || url.password) throw new BlockedUrlError('Sin credenciales en la URL');
  if (!allowAnyPort && url.port && url.port !== '80' && url.port !== '443') throw new BlockedUrlError('Puerto no permitido');
  return url;
}

/**
 * GET con: solo http/https, DNS resuelto y verificado en la misma conexión (sin hueco para
 * "DNS rebinding"), cada redirección verificada (máx. 3), 5 s de timeout, tope de bytes y sin cookies.
 */
export async function safeFetch(raw: string, options: SafeFetchOptions): Promise<SafeResponse> {
  const isBlocked = options.isBlocked ?? isBlockedAddress;
  const resolve = options.resolve ?? dnsLookup;
  const deadline = Date.now() + (options.timeoutMs ?? 5000);
  let current = raw;

  const lookup: LookupFunction = (hostname, lookupOptions, callback) => {
    resolve(hostname, { all: true, verbatim: true }, (error, addresses: LookupAddress[]) => {
      if (error) return callback(error, '', 4);
      // Si alguna de las IPs es interna se rechaza todo el host.
      if (!addresses.length || addresses.some((a) => isBlocked(a.address))) return callback(new BlockedUrlError('Dirección no permitida'), '', 4);
      if (lookupOptions.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
      const first = addresses[0]!;
      callback(null, first.address, first.family);
    });
  };

  for (let hop = 0; hop <= (options.maxRedirects ?? 3); hop++) {
    const url = checkUrl(current, options.allowAnyPort ?? false);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && isBlocked(host)) throw new BlockedUrlError('Dirección no permitida');
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new FetchFailedError('Tiempo agotado');

    const response = await new Promise<{ status: number; location: string | undefined; contentType: string; body: Buffer }>((resolveRes, reject) => {
      const client = url.protocol === 'https:' ? https : http;
      const req = client.request(
        url,
        {
          method: 'GET',
          lookup,
          timeout: remaining,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RecetarioImport/1.0)', Accept: options.accept ?? 'text/html,application/xhtml+xml', 'Accept-Language': 'es-AR,es;q=0.9' },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400) {
            res.resume();
            return resolveRes({ status, location: res.headers.location, contentType: '', body: Buffer.alloc(0) });
          }
          const declared = Number(res.headers['content-length'] ?? 0);
          if (declared > options.maxBytes) {
            req.destroy();
            return reject(new FetchFailedError('Archivo demasiado grande'));
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > options.maxBytes) {
              req.destroy(new FetchFailedError('Archivo demasiado grande'));
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => resolveRes({ status, location: undefined, contentType: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks) }));
          res.on('error', reject);
        },
      );
      const timer = setTimeout(() => req.destroy(new FetchFailedError('Tiempo agotado')), remaining);
      req.on('timeout', () => req.destroy(new FetchFailedError('Tiempo agotado')));
      req.on('error', (error) => reject(error instanceof BlockedUrlError || error instanceof FetchFailedError ? error : new FetchFailedError(error.message)));
      req.on('close', () => clearTimeout(timer));
      req.end();
    });

    if (response.status >= 300 && response.status < 400) {
      if (!response.location) throw new FetchFailedError('Redirección sin destino');
      current = new URL(response.location, url).href;
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new FetchFailedError(`HTTP ${response.status}`);
    return { url: url.href, contentType: response.contentType, body: response.body };
  }
  throw new FetchFailedError('Demasiadas redirecciones');
}
