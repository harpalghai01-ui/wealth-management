"use server";

import { redirect } from "next/navigation";
import {
  clearSession,
  createInitialAccount,
  isAuthConfigured,
  recoverUsername,
  resetCredentials,
  resetPassword,
  startSession,
  verifyLogin,
} from "@/lib/auth";

export type AuthActionState = {
  error: string;
  username?: string;
};

function value(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function destination(formData: FormData): string {
  const next = value(formData, "next");
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/auth")
    ? next
    : "/";
}

export async function createAccountAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (isAuthConfigured()) return { error: "An account is already set up. Please sign in." };
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (password !== confirmPassword) return { error: "The passwords do not match." };
  try {
    const username = createInitialAccount({
      username: value(formData, "username"),
      password,
      passcode: value(formData, "passcode"),
      securityQuestion: value(formData, "securityQuestion"),
      securityAnswer: value(formData, "securityAnswer"),
    });
    await startSession(username);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Unable to create the account." };
  }
  redirect(destination(formData));
}

export async function loginAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isAuthConfigured()) return { error: "Create your account to get started." };
  const result = verifyLogin(value(formData, "username"), String(formData.get("password") ?? ""));
  if (!result.ok) return { error: result.error };
  await startSession(result.username);
  redirect(destination(formData));
}

export async function forgotUsernameAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const result = recoverUsername(value(formData, "passcode"), value(formData, "securityAnswer"));
  return result.ok ? { error: "", username: result.username } : { error: result.error };
}

export async function resetPasswordAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirmPassword") ?? "")) {
    return { error: "The passwords do not match." };
  }
  const result = resetPassword({
    passcode: value(formData, "passcode"),
    answer: value(formData, "securityAnswer"),
    password,
  });
  if (!result.ok) return { error: result.error };
  redirect("/auth?mode=login&reset=1");
}

export async function resetCredentialsAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirmPassword") ?? "")) {
    return { error: "The passwords do not match." };
  }
  const result = resetCredentials({
    passcode: value(formData, "passcode"),
    answer: value(formData, "securityAnswer"),
    username: value(formData, "username"),
    password,
  });
  if (!result.ok) return { error: result.error };
  redirect("/auth?mode=login&reset=1");
}

export async function logoutAction() {
  await clearSession();
  redirect("/auth");
}
