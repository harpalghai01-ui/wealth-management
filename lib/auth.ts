import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import { hashSecret, normalizeSecurityAnswer, verifySecret } from "./auth-crypto";

const sessionCookie = "portfolio_session";
const sessionDays = 14;
const attemptWindowMs = 15 * 60 * 1000;
const maxAttempts = 10;

type Account = {
  username: string;
  passwordSalt: string;
  passwordHash: string;
  passcodeSalt: string;
  passcodeHash: string;
  securityQuestion: string;
  securitySalt: string;
  securityHash: string;
};

function account(): Account | null {
  const row = getDb()
    .prepare(
      `SELECT username, password_salt, password_hash, passcode_salt, passcode_hash,
              security_question, security_salt, security_hash
       FROM auth_account WHERE id = 1`,
    )
    .get();
  if (!row) return null;
  return {
    username: String(row.username),
    passwordSalt: String(row.password_salt),
    passwordHash: String(row.password_hash),
    passcodeSalt: String(row.passcode_salt),
    passcodeHash: String(row.passcode_hash),
    securityQuestion: String(row.security_question),
    securitySalt: String(row.security_salt),
    securityHash: String(row.security_hash),
  };
}

export function isAuthConfigured(): boolean {
  return account() !== null;
}

export function getSecurityQuestion(): string | null {
  return account()?.securityQuestion ?? null;
}

export function validUsername(value: string): boolean {
  return /^[A-Za-z0-9._-]{3,40}$/.test(value);
}

export function validPassword(value: string): boolean {
  return value.length >= 12 && value.length <= 256;
}

function nowIso() {
  return new Date().toISOString();
}

function recentAttempts(): number {
  const since = new Date(Date.now() - attemptWindowMs).toISOString();
  return Number(
    getDb().prepare(`SELECT COUNT(*) AS count FROM auth_attempts WHERE attempted_at >= ?`).get(since)?.count ?? 0,
  );
}

function assertAttemptAllowed() {
  if (recentAttempts() >= maxAttempts) {
    throw new Error("Too many attempts. Please wait 15 minutes before trying again.");
  }
}

function failedAttempt(): string {
  getDb().prepare(`INSERT INTO auth_attempts (attempted_at) VALUES (?)`).run(nowIso());
  return "The credentials or recovery details did not match.";
}

function successfulAttempt() {
  getDb().prepare(`DELETE FROM auth_attempts`).run();
}

export function createInitialAccount(input: {
  username: string;
  password: string;
  passcode: string;
  securityQuestion: string;
  securityAnswer: string;
}): string {
  if (account()) throw new Error("An account already exists.");
  if (!validUsername(input.username)) throw new Error("Use 3–40 letters, numbers, dots, underscores, or hyphens for the username.");
  if (!validPassword(input.password)) throw new Error("Use a password between 12 and 256 characters.");
  if (!/^\d{6}$/.test(input.passcode)) throw new Error("The passcode must contain exactly six digits.");
  if (input.securityQuestion.trim().length < 8 || input.securityQuestion.trim().length > 160) {
    throw new Error("Write a security question between 8 and 160 characters.");
  }
  const answer = normalizeSecurityAnswer(input.securityAnswer);
  if (answer.length < 2 || answer.length > 160) throw new Error("Enter a security answer between 2 and 160 characters.");

  const password = hashSecret(input.password);
  const passcode = hashSecret(input.passcode);
  const securityAnswer = hashSecret(answer);
  getDb()
    .prepare(
      `INSERT INTO auth_account (
        id, username, password_salt, password_hash, passcode_salt, passcode_hash,
        security_question, security_salt, security_hash, created_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.username.trim(),
      password.salt,
      password.hash,
      passcode.salt,
      passcode.hash,
      input.securityQuestion.trim(),
      securityAnswer.salt,
      securityAnswer.hash,
      nowIso(),
    );
  return input.username.trim();
}

export function verifyLogin(username: string, password: string): { ok: true; username: string } | { ok: false; error: string } {
  try {
    assertAttemptAllowed();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Too many attempts." };
  }
  const found = account();
  if (found && found.username.toLocaleLowerCase("en") === username.trim().toLocaleLowerCase("en") &&
      verifySecret(password, found.passwordSalt, found.passwordHash)) {
    successfulAttempt();
    return { ok: true, username: found.username };
  }
  return { ok: false, error: failedAttempt() };
}

function verifyRecovery(passcode: string, answer: string): Account | null {
  assertAttemptAllowed();
  const found = account();
  if (!found) return null;
  const passcodeMatches = verifySecret(passcode, found.passcodeSalt, found.passcodeHash);
  const answerMatches = verifySecret(
    normalizeSecurityAnswer(answer),
    found.securitySalt,
    found.securityHash,
  );
  return passcodeMatches && answerMatches ? found : null;
}

export function recoverUsername(passcode: string, answer: string): { ok: true; username: string } | { ok: false; error: string } {
  try {
    const found = verifyRecovery(passcode, answer);
    if (!found) return { ok: false, error: failedAttempt() };
    successfulAttempt();
    return { ok: true, username: found.username };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to verify recovery details." };
  }
}

export function resetPassword(input: {
  passcode: string;
  answer: string;
  password: string;
}): { ok: true } | { ok: false; error: string } {
  try {
    const found = verifyRecovery(input.passcode, input.answer);
    if (!found) return { ok: false, error: failedAttempt() };
    if (!validPassword(input.password)) {
      return { ok: false, error: "Use a password between 12 and 256 characters." };
    }
    const password = hashSecret(input.password);
    getDb()
      .prepare(`UPDATE auth_account SET password_salt = ?, password_hash = ? WHERE id = 1`)
      .run(password.salt, password.hash);
    getDb().prepare(`DELETE FROM auth_sessions`).run();
    successfulAttempt();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to reset the password." };
  }
}

export function resetCredentials(input: {
  passcode: string;
  answer: string;
  username: string;
  password: string;
}): { ok: true } | { ok: false; error: string } {
  try {
    const found = verifyRecovery(input.passcode, input.answer);
    if (!found) return { ok: false, error: failedAttempt() };
    if (!validUsername(input.username)) {
      return { ok: false, error: "Use 3–40 letters, numbers, dots, underscores, or hyphens for the username." };
    }
    if (!validPassword(input.password)) {
      return { ok: false, error: "Use a password between 12 and 256 characters." };
    }
    const password = hashSecret(input.password);
    getDb()
      .prepare(`UPDATE auth_account SET username = ?, password_salt = ?, password_hash = ? WHERE id = 1`)
      .run(input.username.trim(), password.salt, password.hash);
    getDb().prepare(`DELETE FROM auth_sessions`).run();
    successfulAttempt();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to reset the account." };
  }
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function startSession(username: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000).toISOString();
  getDb()
    .prepare(`INSERT INTO auth_sessions (session_hash, expires_at, created_at) VALUES (?, ?, ?)`)
    .run(tokenHash(token), expiresAt, nowIso());
  const jar = await cookies();
  const requestHeaders = await headers();
  const protocol = requestHeaders.get("x-app-protocol") ?? requestHeaders.get("x-forwarded-proto")?.split(",")[0];
  jar.set(sessionCookie, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production" && protocol === "https",
    path: "/",
    expires: new Date(expiresAt),
  });
  return username;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(sessionCookie)?.value;
  if (token) getDb().prepare(`DELETE FROM auth_sessions WHERE session_hash = ?`).run(tokenHash(token));
  jar.delete(sessionCookie);
}

export async function isAuthenticated(): Promise<boolean> {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return false;
  const hash = tokenHash(token);
  const session = getDb()
    .prepare(`SELECT expires_at FROM auth_sessions WHERE session_hash = ?`)
    .get(hash);
  if (!session || String(session.expires_at) <= nowIso()) {
    getDb().prepare(`DELETE FROM auth_sessions WHERE session_hash = ?`).run(hash);
    return false;
  }
  return true;
}

export async function requireAuthenticated() {
  if (!(await isAuthenticated())) redirect("/auth");
}

export async function setSessionForUsername(username: string) {
  return startSession(username);
}

export async function clearSession() {
  return endSession();
}
