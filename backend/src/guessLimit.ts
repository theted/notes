import net from 'node:net';

// Limits how many unknown passwords one client may try: a few at once, then one more every few
// minutes, so somebody who mistyped a lot is let in again soon. Passwords that already worked for a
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

// `max` tries at once, and as many per window
export const createGuessLimit = (max: number, windowMs = HOUR, now: () => number = Date.now) => {
  const perTry = windowMs / Math.max(1, max);
  // `at`: since when the next try has been on its way back
  const tried = new Map<string, { used: number; at: number; hashes: Set<string> }>();
  const known = new Map<string, number>();

  // This client's tries, with the ones that have come back by now taken off
  const entryFor = (client: string, t: number) => {
    const entry = tried.get(client);
    const back = entry ? Math.floor((t - entry.at) / perTry) : 0;
    if (entry && back < entry.used) {
      entry.used -= back;
      entry.at += back * perTry;
      return entry;
    }
    const fresh = { used: 0, at: t, hashes: new Set<string>() };
    tried.delete(client);
    tried.set(client, fresh);
    trim(tried);
    return fresh;
  };

  return {
    // Call before looking the password up, so parallel requests are all counted. Returns how many
    // seconds to wait, or 0 if this one may go ahead.
    attempt: (client: string, hash: string): number => {
      const t = now();
      if ((known.get(`${client} ${hash}`) ?? 0) > t) return 0;
      const entry = entryFor(client, t);
      if (entry.hashes.has(hash)) return 0;
      if (entry.used >= max) return Math.ceil((entry.at + perTry - t) / 1000);
      entry.hashes.add(hash);
      entry.used++;
      return 0;
    },
    // The password opened an existing notebook, so it wasn't a guess: hand the try back
    worked: (client: string, hash: string) => {
      const key = `${client} ${hash}`;
      if ((known.get(key) ?? 0) > now()) return;
      const entry = tried.get(client);
      if (entry?.hashes.delete(hash)) entry.used = Math.max(0, entry.used - 1);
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
