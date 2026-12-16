import { SharedRequest } from '../types';

/**
 * Returns true if a shared request's matching window has expired (or remaining countdown reached 0
 * while not confirmed/cancelled).
 */
export function isRequestExpired(req: Pick<SharedRequest, 'status' | 'remainingSeconds'>): boolean {
  if (req.status === 'expired') return true;
  if (req.status === 'confirmed' || req.status === 'cancelled') return false;
  return req.remainingSeconds <= 0;
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Resolves the authoritative expiration timestamp (preferring backend `expiredAt`,
 * then `expiresAt`, then `createdAt`).
 */
export function getExpiredTimestampMs(
  req: Pick<SharedRequest, 'expiredAt' | 'expiresAt' | 'createdAt'>
): number {
  return (
    parseTimestampMs(req.expiredAt) ||
    parseTimestampMs(req.expiresAt) ||
    parseTimestampMs(req.createdAt)
  );
}

/**
 * Centralized discovery request selector for Home and Discover:
 * - Excludes cancelled and confirmed requests
 * - Deduplicates by stable request ID
 * - Keeps all currently active requests first (preserving incoming relevance order)
 * - Appends at most ONE single most recently expired request after all active requests
 */
export function selectDiscoveryRequests(requests: SharedRequest[]): SharedRequest[] {
  const byId = new Map<string, SharedRequest>();

  for (const req of requests) {
    if (!req?.id) continue;
    if (req.status === 'cancelled' || req.status === 'confirmed') continue;

    const existing = byId.get(req.id);
    if (!existing) {
      byId.set(req.id, req);
      continue;
    }

    // Prefer whichever duplicate reflects more recent state (e.g. already expired or newer timestamp)
    const existingExpired = isRequestExpired(existing);
    const nextExpired = isRequestExpired(req);
    if (nextExpired && !existingExpired) {
      byId.set(req.id, req);
    } else if (
      getExpiredTimestampMs(req) > getExpiredTimestampMs(existing) ||
      parseTimestampMs(req.createdAt) > parseTimestampMs(existing.createdAt)
    ) {
      byId.set(req.id, req);
    }
  }

  const active: SharedRequest[] = [];
  const expired: SharedRequest[] = [];

  for (const req of byId.values()) {
    if (isRequestExpired(req)) {
      expired.push(req);
    } else {
      active.push(req);
    }
  }

  if (expired.length === 0) {
    return active;
  }

  expired.sort((a, b) => {
    const expDiff = getExpiredTimestampMs(b) - getExpiredTimestampMs(a);
    if (expDiff !== 0) return expDiff;
    const createdDiff = parseTimestampMs(b.createdAt) - parseTimestampMs(a.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return b.id.localeCompare(a.id);
  });

  return [...active, expired[0]];
}
