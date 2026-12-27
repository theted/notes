import type { RequestHandler } from 'express';
import crypto from 'node:crypto';
import { User } from './orm.js';
import { clientKey, createGuessLimit } from './guessLimit.js';

declare module 'express-serve-static-core' {
  interface Request {
    // Set by requirePassword: whose notebook this is, and whether this request just created it
    userId: number;
    isNewNotebook: boolean;
  }
}

// Unknown passwords each client may try at once, and then per hour, evenly spread
export const UNKNOWN_PASSWORDS_PER_HOUR = Number(process.env.UNKNOWN_PASSWORDS_PER_HOUR ?? 10);
// Only for new notebooks: existing ones keep opening with whatever password they have
export const MIN_NEW_PASSWORD_LENGTH = 8;

const guesses = createGuessLimit(UNKNOWN_PASSWORDS_PER_HOUR);

export const hashPassword = (password: string): string =>
  crypto.createHash('sha256').update(password).digest('hex');

// Two first requests can arrive at once. The unique hash lets one of them win, and the other then
// finds it. (Sequelize's findOrCreate opens a transaction each, which SQLite refuses in parallel.)
const createUser = async (password_hash: string): Promise<{ user: User; created: boolean }> => {
  try {
    return { user: await User.create({ password_hash }), created: true };
  } catch (e) {
    const user = await User.findOne({ where: { password_hash } });
    if (!user) throw e;
    return { user, created: false };
  }
};

// Finds the notebook this password opens, or creates one, and attaches it to the request
export const requirePassword: RequestHandler = async (req, res, next) => {
  const password = req.header('x-password') ?? '';
  if (!password) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const hash = hashPassword(password);
  const client = clientKey(req.ip);

  const wait = guesses.attempt(client, hash);
  if (wait > 0) {
    res
      .set('Retry-After', String(wait))
      .status(429)
      .json({
        error: 'Too many passwords',
        message: `Too many different passwords from your connection. Try again in ${Math.ceil(wait / 60)} min.`,
      });
    return;
  }

  const existing = await User.findOne({ where: { password_hash: hash } });
  if (existing) {
    guesses.worked(client, hash);
    req.userId = existing.id;
    req.isNewNotebook = false;
    next();
    return;
  }

  if (password.length < MIN_NEW_PASSWORD_LENGTH) {
    res.status(401).json({
      error: 'Unauthorized',
      message: `No notebook opens with that password. A new one needs at least ${MIN_NEW_PASSWORD_LENGTH} characters.`,
    });
    return;
  }
  guesses.creating(client, hash);
  const { user, created } = await createUser(hash);
  req.userId = user.id;
  req.isNewNotebook = created;
  next();
};
