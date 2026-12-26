// Turns passwords into hashes that are slow to guess (scrypt). That takes about
// a quarter of a second, and the free plan gives a normal request 10 ms. A
// Durable Object gets 30 seconds, so the work is done in one. It stores nothing.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// The settings OWASP recommends for 32 MB of memory. They are written into every
// hash, so they can be raised later without breaking older ones.
const SETTINGS = { N: 2 ** 15, r: 8, p: 3 };
const LENGTH = 32;

const scrypt = (password, salt, { N, r, p }) => scryptSync(password.normalize("NFKC"), salt, LENGTH, { N, r, p, maxmem: 64 * 1024 * 1024 });

export function hashPassword(password) {
  const salt = randomBytes(16);
  const { N, r, p } = SETTINGS;
  return ["scrypt", N, r, p, salt.toString("base64"), scrypt(password, salt, SETTINGS).toString("base64")].join("$");
}

export function passwordMatches(password, stored) {
  const [, N, r, p, salt, hash] = stored.split("$");
  return timingSafeEqual(scrypt(password, Buffer.from(salt, "base64"), { N: Number(N), r: Number(r), p: Number(p) }), Buffer.from(hash, "base64"));
}

// Without a stored hash it makes one, and with one it checks against it.
export class PasswordHasher {
  async fetch(request) {
    const { password, stored } = await request.json();
    return Response.json(stored ? { matches: passwordMatches(password, stored) } : { hash: hashPassword(password) });
  }
}
