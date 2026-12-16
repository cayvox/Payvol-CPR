/**
 * Thin network clients for the demo. All Ledger API calls go through the SSH
 * tunnel (base URL + Host header from .env); Scan calls go direct HTTPS.
 * Read-only unless the method is explicitly a submission.
 *
 * Uses node:http/https directly (not fetch): the tunneled Ledger API is
 * reached via an nginx host-header route, and the fetch spec forbids
 * overriding the Host header.
 */

import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

export interface LedgerConfig {
  baseUrl: string;
  hostHeader: string;
}

function http(
  url: string,
  opts: { method: string; body?: string; hostHeader?: string },
  timeoutMs = 120_000,
): Promise<unknown> {
  const u = new URL(url);
  const isHttps = u.protocol === 'https:';
  const fn = isHttps ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = fn(
      {
        host: u.hostname,
        port: u.port || (isHttps ? 443 : 80),
        path: u.pathname + u.search,
        method: opts.method,
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          ...(opts.hostHeader ? { Host: opts.hostHeader } : {}),
        },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk: Buffer) => (text += chunk.toString()));
        res.on('end', () => {
          if (!res.statusCode || res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode} ${url}: ${text.slice(0, 500)}`));
            return;
          }
          try {
            resolve(text === '' ? {} : JSON.parse(text));
          } catch {
            reject(new Error(`non-JSON response from ${url}: ${text.slice(0, 200)}`));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`timeout after ${timeoutMs}ms: ${url}`)));
    req.on('error', reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

export function ledgerClient(cfg: LedgerConfig) {
  return {
    get: (path: string) => http(cfg.baseUrl + path, { method: 'GET', hostHeader: cfg.hostHeader }),
    post: (path: string, body: unknown) =>
      http(cfg.baseUrl + path, {
        method: 'POST',
        body: JSON.stringify(body),
        hostHeader: cfg.hostHeader,
      }),
  };
}

export function scanClient(baseUrl: string) {
  return {
    get: (path: string) => http(baseUrl + path, { method: 'GET' }),
    post: (path: string, body: unknown) =>
      http(baseUrl + path, { method: 'POST', body: JSON.stringify(body) }),
  };
}
