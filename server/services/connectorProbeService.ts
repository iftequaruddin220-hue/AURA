import net from 'net';
import dns from 'dns/promises';

export type VerifiedConnectorStatus =
  | 'NOT_IMPLEMENTED'
  | 'CONFIGURED_UNVERIFIED'
  | 'CONNECTED_VERIFIED'
  | 'FAILED';

export interface ConnectorProbeResult {
  status: VerifiedConnectorStatus;
  latencyMs: number;
  message: string;
}

const IMPLEMENTED_ENGINES = new Set(['REST_API', 'POSTGRESQL']);

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, link-local, or private space.
 */
export function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('::ffff:192.168.') ||
    normalized.startsWith('::ffff:169.254.')
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(normalized);
  if (!ipv4Match) return false;
  const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export async function validateSafeExternalHost(hostname: string): Promise<{ ok: boolean; reason?: string }> {
  const host = hostname.trim().toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Loopback and internal hostnames are blocked by SSRF policy.' };
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      return { ok: false, reason: 'Private, loopback, or metadata IP addresses are blocked by SSRF policy.' };
    }
    return { ok: true };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) {
      return { ok: false, reason: 'Hostname could not be resolved.' };
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return { ok: false, reason: 'Hostname resolves to a private or blocked IP address.' };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'DNS resolution failed for the target host.' };
  }
}

/**
 * Executes a real, bounded network connectivity probe for supported connector types.
 * Unsupported engines explicitly report NOT_IMPLEMENTED rather than faking CONNECTED.
 */
export async function probeConnector(config: {
  type: string;
  host?: string | null;
  port?: number | null;
  endpointUrl?: string | null;
}): Promise<ConnectorProbeResult> {
  const start = Date.now();
  const type = config.type.toUpperCase();

  if (!IMPLEMENTED_ENGINES.has(type)) {
    return {
      status: 'NOT_IMPLEMENTED',
      latencyMs: 0,
      message: `${type} connector driver is not yet implemented on this server. Only REST_API and PostgreSQL TCP probes are currently implemented.`,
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

    const hostCheck = await validateSafeExternalHost(parsed.hostname);
    if (!hostCheck.ok) {
      return {
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: hostCheck.reason || 'Host blocked by SSRF policy.',
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(parsed.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (resp.status >= 200 && resp.status < 400) {
        return {
          status: 'CONNECTED_VERIFIED',
          latencyMs,
          message: `Verified HTTPS ${resp.status} response from ${parsed.hostname} in ${latencyMs}ms (connectivity probe only; automated data sync is not yet implemented).`,
        };
      }
      return {
        status: 'FAILED',
        latencyMs,
        message: `Remote endpoint responded with HTTP ${resp.status}.`,
      };
    } catch (err) {
      return {
        status: 'FAILED',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? `Network probe failed: ${err.message}` : 'Network probe failed.',
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  // POSTGRESQL TCP reachability probe (SSRF-guarded)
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

  const hostCheck = await validateSafeExternalHost(host);
  if (!hostCheck.ok) {
    return {
      status: 'FAILED',
      latencyMs: Date.now() - start,
      message: hostCheck.reason || 'Host blocked by SSRF policy.',
    };
  }

  return await new Promise<ConnectorProbeResult>((resolve) => {
    const socket = net.createConnection({ host, port, timeout: 4000 });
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
        status: 'CONNECTED_VERIFIED',
        latencyMs,
        message: `TCP handshake verified to ${host}:${port} in ${latencyMs}ms (network reachability only; SQL authentication and table sync are not yet implemented).`,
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
