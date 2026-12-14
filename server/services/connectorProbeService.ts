import net from 'net';
import https from 'https';
import dns from 'dns/promises';

export type VerifiedConnectorStatus =
  | 'NOT_IMPLEMENTED'
  | 'CONFIGURED_UNVERIFIED'
  | 'NETWORK_REACHABLE'
  | 'FAILED';

export interface ConnectorProbeResult {
  status: VerifiedConnectorStatus;
  latencyMs: number;
  message: string;
}

export interface HostValidationResult {
  ok: boolean;
  resolvedIp?: string;
  family?: 4 | 6;
  reason?: string;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const IMPLEMENTED_ENGINES = new Set(['REST_API', 'POSTGRESQL']);

function parseIpv4ToOctets(ip: string): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) return null;
  const octets = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])] as [
    number,
    number,
    number,
    number,
  ];
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;
  return octets;
}

function isBlockedIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  // 0.0.0.0/8 ("this" network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (Carrier-Grade NAT RFC6598)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (Link-local / Cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments) & 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  // 192.168.0.0/16 (RFC1918 private)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (Benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 198.51.100.0/24 (TEST-NET-2)
  if (a === 198 && b === 51 && c === 100) return true;
  // 203.0.113.0/24 (TEST-NET-3)
  if (a === 203 && b === 0 && c === 113) return true;
  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved / Broadcast 255.255.255.255)
  if (a >= 224) return true;
  if (a === 255 && b === 255 && c === 255 && d === 255) return true;
  return false;
}

function expandIpv6(ip: string): number[] | null {
  // Strip zone index if present (e.g. fe80::1%eth0)
  let clean = ip.split('%')[0].toLowerCase();

  // Convert trailing embedded IPv4 (e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254) into two 16-bit hex groups
  const lastColon = clean.lastIndexOf(':');
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4ToOctets(clean.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    clean = `${clean.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const parts = clean.split('::');
  if (parts.length > 2) return null;
  const left = parts[0] ? parts[0].split(':') : [];
  const right = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (parts.length === 1 && missing !== 0) return null;
  if (parts.length === 2 && missing < 0) return null;

  const full = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (full.length !== 8) return null;
  const groups: number[] = [];
  for (const g of full) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    groups.push(parseInt(g, 16));
  }
  return groups;
}

/**
 * Checks whether an IPv4 or IPv6 address (including IPv4-mapped/compatible IPv6,
 * multicast, documentation, link-local, unique-local, CGNAT, or reserved blocks)
 * is disallowed for outbound SSRF-protected probes.
 */
export function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!normalized) return true;

  const v4 = parseIpv4ToOctets(normalized);
  if (v4) {
    return isBlockedIpv4Octets(v4[0], v4[1], v4[2], v4[3]);
  }

  const v6 = expandIpv6(normalized);
  if (!v6) return true; // Fail closed on unparseable IP

  const [g0, g1, g2, g3, g4, g5, g6, g7] = v6;

  // ::/128 (unspecified) and ::1/128 (loopback)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6) or ::0:0:0:0:0:x.x.x.x (IPv4-compatible deprecated) or 64:ff9b::/96 (NAT64)
  const isV4Mapped =
    g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0);
  const isNat64 = g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  if (isV4Mapped || isNat64) {
    const a = (g6 >> 8) & 0xff;
    const b = g6 & 0xff;
    const c = (g7 >> 8) & 0xff;
    const d = g7 & 0xff;
    return isBlockedIpv4Octets(a, b, c, d);
  }

  // fc00::/7 (Unique Local Address: fc00:: - fdff::)
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-local unicast)
  if ((g0 & 0xffc0) === 0xfe80) return true;
  // fec0::/10 (Deprecated site-local)
  if ((g0 & 0xffc0) === 0xfec0) return true;
  // ff00::/8 (Multicast)
  if ((g0 & 0xff00) === 0xff00) return true;
  // 2001:db8::/32 (Documentation)
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  // 100::/64 (Discard-only)
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;

  return false;
}

const defaultDnsLookup: DnsLookupFn = async (hostname) => {
  return await dns.lookup(hostname, { all: true });
};

/**
 * Validates that a hostname is external and resolves ONLY to non-private, non-reserved IPs.
 * Returns the first validated resolved IP so callers can pin outbound sockets to that exact IP
 * and defeat DNS rebinding (TOCTOU) attacks.
 */
export async function validateSafeExternalHost(
  hostname: string,
  lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<HostValidationResult> {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  const hostLabels = host.split('.').filter(Boolean);
  const topLabel = hostLabels.length > 0 ? hostLabels[hostLabels.length - 1] : '';
  if (
    !host ||
    host === 'localhost' ||
    topLabel === 'localhost' ||
    topLabel === 'local' ||
    topLabel === 'internal' ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, reason: 'Loopback and internal hostnames are blocked by SSRF policy.' };
  }

  const ipFamily = net.isIP(host);
  if (ipFamily === 4 || ipFamily === 6) {
    if (isPrivateOrBlockedIp(host)) {
      return { ok: false, reason: 'Private, loopback, reserved, or metadata IP addresses are blocked by SSRF policy.' };
    }
    return { ok: true, resolvedIp: host, family: ipFamily };
  }

  try {
    const records = await lookupFn(host);
    if (!records.length) {
      return { ok: false, reason: 'Hostname could not be resolved.' };
    }
    // Reject mixed DNS records if ANY resolved address is private or blocked.
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return { ok: false, reason: 'Hostname resolves to a private or blocked IP address.' };
      }
    }
    const primary = records[0];
    const family: 4 | 6 = primary.family === 6 || net.isIP(primary.address) === 6 ? 6 : 4;
    return { ok: true, resolvedIp: primary.address, family };
  } catch {
    return { ok: false, reason: 'DNS resolution failed for the target host.' };
  }
}

/**
 * Executes a pinned HTTPS HEAD probe using the already-validated IP address
 * (preserving TLS SNI via servername and rejecting all redirects).
 */
export function executePinnedHttpsProbe(params: {
  parsedUrl: URL;
  resolvedIp: string;
  family: 4 | 6;
  timeoutMs?: number;
}): Promise<{ statusCode: number }> {
  const timeoutMs = params.timeoutMs ?? 5000;
  return new Promise((resolve, reject) => {
    const port = params.parsedUrl.port ? Number(params.parsedUrl.port) : 443;
    const req = https.request(
      {
        protocol: 'https:',
        hostname: params.parsedUrl.hostname,
        servername: params.parsedUrl.hostname,
        port,
        path: `${params.parsedUrl.pathname || '/'}${params.parsedUrl.search || ''}`,
        method: 'HEAD',
        timeout: timeoutMs,
        headers: {
          Host: params.parsedUrl.host,
          'User-Agent': 'AURA-Connectivity-Probe/2.0',
        },
        lookup: (_hostname, _options, callback) => {
          callback(null, params.resolvedIp, params.family);
        },
      },
      (res) => {
        res.resume();
        resolve({ statusCode: res.statusCode ?? 0 });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`HTTPS probe timed out after ${timeoutMs}ms.`));
    });
    req.on('error', (err) => {
      reject(err);
    });
    req.end();
  });
}

/**
 * Executes a real, bounded, SSRF-hardened network connectivity probe for supported connector types.
 * Unsupported engines explicitly report NOT_IMPLEMENTED rather than faking reachability.
 * Supported probes return NETWORK_REACHABLE (never claiming full auth or data sync).
 */
export async function probeConnector(
  config: {
    type: string;
    host?: string | null;
    port?: number | null;
    endpointUrl?: string | null;
  },
  options?: {
    lookupFn?: DnsLookupFn;
    httpsProbeFn?: typeof executePinnedHttpsProbe;
  }
): Promise<ConnectorProbeResult> {
  const start = Date.now();
  const type = config.type.toUpperCase();
  const lookupFn = options?.lookupFn ?? defaultDnsLookup;
  const httpsProbeFn = options?.httpsProbeFn ?? executePinnedHttpsProbe;

  if (!IMPLEMENTED_ENGINES.has(type)) {
    return {
      status: 'NOT_IMPLEMENTED',
      latencyMs: 0,
      message: `${type} connector driver is not yet implemented on this server. Only REST_API HTTPS and PostgreSQL TCP network probes are currently implemented.`,
    };
  }

  if (type === 'REST_API') {
    const rawUrl = (config.endpointUrl || config.host || '').trim();
    if (!rawUrl) {
      return {
        status: 'CONFIGURED_UNVERIFIED',
        latencyMs: 0,
        message: 'Endpoint URL is required before testing connectivity.',
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return {
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: 'Invalid URL format. Provide an https:// endpoint.',
      };
    }

    if (parsed.protocol !== 'https:') {
      return {
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: 'Only https:// endpoints are permitted for REST API connectors.',
      };
    }

    const hostCheck = await validateSafeExternalHost(parsed.hostname, lookupFn);
    if (!hostCheck.ok || !hostCheck.resolvedIp || !hostCheck.family) {
      return {
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: hostCheck.reason || 'Host blocked by SSRF policy.',
      };
    }

    try {
      const { statusCode } = await httpsProbeFn({
        parsedUrl: parsed,
        resolvedIp: hostCheck.resolvedIp,
        family: hostCheck.family,
        timeoutMs: 5000,
      });
      const latencyMs = Date.now() - start;

      // Reject 3xx redirects explicitly to prevent redirect-based SSRF to internal networks.
      if (statusCode >= 300 && statusCode < 400) {
        return {
          status: 'FAILED',
          latencyMs,
          message: `Redirect response (HTTP ${statusCode}) blocked by SSRF policy. Provide the final direct https:// endpoint.`,
        };
      }

      if (statusCode >= 200 && statusCode < 300) {
        return {
          status: 'NETWORK_REACHABLE',
          latencyMs,
          message: `Network reachable: HTTPS ${statusCode} from ${parsed.hostname} in ${latencyMs}ms (connectivity probe only; authentication and data sync are not implemented).`,
        };
      }

      return {
        status: 'FAILED',
        latencyMs,
        message: `Remote endpoint responded with HTTP ${statusCode}.`,
      };
    } catch (err) {
      return {
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? `Network probe failed: ${err.message}` : 'Network probe failed.',
      };
    }
  }

  // POSTGRESQL TCP reachability probe (SSRF-guarded with IP pinning)
  const host = (config.host || '').trim();
  const port = Number(config.port) || 5432;
  if (!host) {
    return {
      status: 'CONFIGURED_UNVERIFIED',
      latencyMs: 0,
      message: 'PostgreSQL host is required before testing connectivity.',
    };
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      status: 'FAILED',
      latencyMs: 0,
      message: 'Port must be an integer between 1 and 65535.',
    };
  }

  const hostCheck = await validateSafeExternalHost(host, lookupFn);
  if (!hostCheck.ok || !hostCheck.resolvedIp) {
    return {
      status: 'FAILED',
      latencyMs: Date.now() - start,
      message: hostCheck.reason || 'Host blocked by SSRF policy.',
    };
  }

  const pinnedIp = hostCheck.resolvedIp;
  return await new Promise<ConnectorProbeResult>((resolve) => {
    const socket = net.createConnection({ host: pinnedIp, port, timeout: 4000 });
    let settled = false;
    const finish = (result: ConnectorProbeResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.on('connect', () => {
      const latencyMs = Date.now() - start;
      finish({
        status: 'NETWORK_REACHABLE',
        latencyMs,
        message: `Network reachable: TCP handshake succeeded to ${host}:${port} in ${latencyMs}ms (network reachability only; SQL authentication and table sync are not implemented).`,
      });
    });
    socket.on('timeout', () => {
      finish({
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: `Connection to ${host}:${port} timed out after 4000ms.`,
      });
    });
    socket.on('error', (err) => {
      finish({
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: `TCP connection refused or unreachable: ${err.message}`,
      });
    });
  });
}
