import crypto from "crypto";
import { promisify } from "util";
import { getUsersCollection, type UserDocument } from "@/lib/mongodb";

/**
 * MongoDB-backed user credential store with salted async `scrypt` password hashing.
 *
 * Kept separate from `src/lib/auth.ts` so the Edge middleware can import
 * `auth.ts` without pulling in `node:crypto` or the MongoDB driver.
 *
 * No default username or password is ever hardcoded or auto-seeded. The diary
 * owner signs in with Google first and sets their own username & password on
 * first login.
 */

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_KEY_LENGTH = 64;

/**
 * Hashes a plaintext password using Node's async `scrypt` with a random 16-byte salt.
 * Stored format: `scrypt$<saltHex>$<derivedKeyHex>`.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = (await scryptAsync(
    plainPassword,
    salt,
    SCRYPT_KEY_LENGTH,
  )) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt$<salt>$<hash>` string
 * using constant-time comparison.
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;

  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const expectedKey = Buffer.from(keyHex, "hex");
  const actualKey = (await scryptAsync(
    plainPassword,
    salt,
    expectedKey.length,
  )) as Buffer;

  if (expectedKey.length !== actualKey.length) return false;
  return crypto.timingSafeEqual(expectedKey, actualKey);
}

/**
 * Returns the configured diary owner account, or `null` if initial username &
 * password setup has not been completed yet.
 */
export async function getOwnerUser(): Promise<UserDocument | null> {
  const users = await getUsersCollection();
  return users.findOne({}, { sort: { createdAt: 1 } });
}

/**
 * Returns true if a local username/password account has already been set up.
 */
export async function hasConfiguredLocalAccount(): Promise<boolean> {
  const users = await getUsersCollection();
  const count = await users.countDocuments({}, { limit: 1 });
  return count > 0;
}

/**
 * One-time setup for the diary owner's local username and password after their
 * first Google OAuth sign-in. Fails if a local account already exists.
 */
export async function setupInitialCredentials(
  username: string,
  password: string,
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  const users = await getUsersCollection();
  const existing = await users.countDocuments({}, { limit: 1 });
  if (existing > 0) {
    return {
      ok: false,
      error: "Username and password have already been configured.",
    };
  }

  const normalizedUsername = username.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await users.insertOne({
    username: normalizedUsername,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  });

  return { ok: true, username: normalizedUsername };
}

/**
 * Verifies a username/password pair against the encrypted password in MongoDB.
 */
export async function verifyUserCredentials(
  username: string,
  password: string,
): Promise<boolean> {
  const users = await getUsersCollection();
  const normalizedUsername = username.trim().toLowerCase();
  const user = await users.findOne({ username: normalizedUsername });
  if (!user) return false;
  return verifyPassword(password, user.passwordHash);
}

/**
 * Verifies the user's current password and updates it to a newly hashed password.
 */
export async function changeUserPassword(
  username: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const users = await getUsersCollection();
  const normalizedUsername = username.trim().toLowerCase();
  const user = await users.findOne({ username: normalizedUsername });

  if (!user) {
    return { ok: false, error: "User account not found." };
  }

  const matches = await verifyPassword(currentPassword, user.passwordHash);
  if (!matches) {
    return { ok: false, error: "Current password is incorrect." };
  }

  const nextHash = await hashPassword(newPassword);
  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash: nextHash,
        updatedAt: new Date(),
      },
    },
  );

  return { ok: true };
}
