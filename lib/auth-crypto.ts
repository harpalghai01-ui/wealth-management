import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const saltLength = 16;
const keyLength = 64;

export function hashSecret(secret: string) {
  const salt = randomBytes(saltLength).toString("hex");
  const hash = scryptSync(secret, salt, keyLength, { N: 32_768, maxmem: 64 * 1024 * 1024 }).toString("hex");
  return { salt, hash };
}

export function verifySecret(secret: string, salt: string, expectedHash: string): boolean {
  const actual = scryptSync(secret, salt, keyLength, { N: 32_768, maxmem: 64 * 1024 * 1024 });
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function normalizeSecurityAnswer(answer: string): string {
  return answer.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}
