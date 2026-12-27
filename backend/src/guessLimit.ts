import net from 'node:net';

// Limits how many unknown passwords one client may try per hour. Passwords that already worked for a
// client are remembered and never limited.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MAX_ENTRIES = 20_000;

// One limiter key per client: an IPv4 address, or the /64 an IPv6 address sits in, since a single
// connection usually owns the whole /64.
export const clientKey = (ip: string | undefined): string => {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const address = ip.split('%')[0];
  if (!net.isIPv6(address)) return ip;
  const [head, tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const gap = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(Math.max(0, gap)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(':')}::/64`;
};

// Maps keep insertion order, so dropping from the front drops the oldest
const trim = (map: Map<string, unknown>) => {
  for (const key of map.keys()) {
    if (map.size <= MAX_ENTRIES) break;
    map.delete(key);
  }
};

export const createGuessLimit = (max: number, windowMs = HOUR, now: () => number = Date.now) => {
  const tried = new Map<string, { resetAt: number; hashes: Set<string> }>();
  const known = new Map<string, number>();

  return {
    // Call before looking the password up, so parallel guesses can't slip past. Returns how many
    // seconds to wait, or 0 if this one may go ahead.
    attempt: (client: string, hash: string): number => {
      const t = now();
      if ((known.get(`${client} ${hash}`) ?? 0) > t) return 0;
      let entry = tried.get(client);
      if (!entry || entry.resetAt <= t) {
        entry = { resetAt: t + windowMs, hashes: new Set() };
        tried.delete(client);
        tried.set(client, entry);
        trim(tried);
      }
      if (entry.hashes.has(hash)) return 0;
      if (entry.hashes.size >= max) return Math.ceil((entry.resetAt - t) / 1000);
      entry.hashes.add(hash);
      return 0;
    },
    // The password opened an existing notebook, so it wasn't a guess: hand the attempt back
    worked: (client: string, hash: string) => {
      const key = `${client} ${hash}`;
      if ((known.get(key) ?? 0) > now()) return;
      tried.get(client)?.hashes.delete(hash);
      known.set(key, now() + DAY);
      trim(known);
    },
    // The password is about to open a new notebook. It keeps working for this client, but it stays
    // counted. Call before inserting, so a parallel request can't have it handed back.
    creating: (client: string, hash: string) => {
      known.set(`${client} ${hash}`, now() + DAY);
      trim(known);
    },
  };
};
