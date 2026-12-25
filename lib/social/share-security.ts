/**
 * Server-only share-password hashing (Node scrypt + timing-safe compare).
 * Passwords are never stored or returned in plaintext: only the salt
 * and derived hash reach the database, and API responses expose just a
 * boolean `passwordProtected`.
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

const KEY_LEN = 64;

export async function hashSharePassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_LEN);
  return { salt: salt.toString("hex"), hash: derived.toString("hex") };
}

export async function verifySharePassword(
  password: string,
  saltHex: string,
  hashHex: string
): Promise<boolean> {
  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    if (expected.length !== KEY_LEN) return false;
    const derived = await scryptAsync(password, salt, KEY_LEN);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
