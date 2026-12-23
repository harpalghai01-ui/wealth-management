"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  createAccountAction,
  forgotUsernameAction,
  loginAction,
  resetCredentialsAction,
  resetPasswordAction,
  type AuthActionState,
} from "@/app/auth/actions";

type AuthMode = "setup" | "login" | "forgot-credentials" | "forgot-password";

const initialState: AuthActionState = { error: "" };

function SubmitButton({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="gw-button gw-auth-submit" type="submit" disabled={pending}>
      {pending ? "Please wait…" : children}
    </button>
  );
}

function ErrorMessage({ error }: { error: string }) {
  return error ? <p className="gw-error gw-span-2" role="alert">{error}</p> : null;
}

function RecoveryFields({ question }: { question: string }) {
  return (
    <>
      <label className="gw-field">
        Six-digit passcode
        <input name="passcode" type="password" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="one-time-code" required />
      </label>
      <label className="gw-field">
        {question}
        <input name="securityAnswer" type="text" autoComplete="off" required />
      </label>
    </>
  );
}

export function AuthForms({
  configured,
  mode,
  question,
  nextPath,
  passwordReset,
}: {
  configured: boolean;
  mode: AuthMode;
  question: string | null;
  nextPath: string;
  passwordReset: boolean;
}) {
  const [loginState, login] = useActionState(loginAction, initialState);
  const [setupState, setup] = useActionState(createAccountAction, initialState);
  const [usernameState, recoverUsername] = useActionState(forgotUsernameAction, initialState);
  const [passwordState, recoverPassword] = useActionState(resetPasswordAction, initialState);
  const [credentialsState, recoverCredentials] = useActionState(resetCredentialsAction, initialState);

  if (!configured || mode === "setup") {
    return (
      <section className="gw-panel gw-auth-card">
        <div className="gw-panel-title"><h1>Create your account</h1></div>
        <p className="gw-note">Set up your sign-in and recovery details. Your credentials are stored locally as secure hashes.</p>
        <form className="gw-form" action={setup}>
          <input type="hidden" name="next" value={nextPath} />
          <label className="gw-field gw-span-2">
            Username
            <input name="username" minLength={3} maxLength={40} autoComplete="username" required />
          </label>
          <label className="gw-field">
            Password (12 characters minimum)
            <input name="password" type="password" minLength={12} maxLength={256} autoComplete="new-password" required />
          </label>
          <label className="gw-field">
            Confirm password
            <input name="confirmPassword" type="password" minLength={12} maxLength={256} autoComplete="new-password" required />
          </label>
          <label className="gw-field gw-span-2">
            Six-digit recovery passcode
            <input name="passcode" type="password" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="new-password" required />
          </label>
          <label className="gw-field gw-span-2">
            Your security question
            <input name="securityQuestion" minLength={8} maxLength={160} placeholder="Write a question only you can answer" required />
          </label>
          <label className="gw-field gw-span-2">
            Answer
            <input name="securityAnswer" maxLength={160} autoComplete="off" required />
          </label>
          <p className="gw-note gw-span-2">Keep your passcode and answer private. Both are required to recover your account.</p>
          <ErrorMessage error={setupState.error} />
          <div className="gw-form-actions gw-span-2"><SubmitButton>Create account</SubmitButton></div>
        </form>
      </section>
    );
  }

  if (mode === "forgot-credentials" && question) {
    return (
      <section className="gw-panel gw-auth-card">
        <div className="gw-panel-title"><h1>Recover username / reset account</h1></div>
        <p className="gw-note">Enter both recovery details. You can reveal your username or replace your username and password.</p>
        <form className="gw-form" action={recoverUsername}>
          <RecoveryFields question={question} />
          <ErrorMessage error={usernameState.error} />
          {usernameState.username ? (
            <p className="gw-preview gw-span-2" role="status">Your username is <strong>{usernameState.username}</strong>.</p>
          ) : null}
          <div className="gw-form-actions gw-span-2"><SubmitButton>Show username</SubmitButton></div>
        </form>
        <form className="gw-form gw-auth-reset-form" action={recoverCredentials}>
          <RecoveryFields question={question} />
          <label className="gw-field">
            New username
            <input name="username" minLength={3} maxLength={40} autoComplete="username" required />
          </label>
          <label className="gw-field">
            New password (12 characters minimum)
            <input name="password" type="password" minLength={12} maxLength={256} autoComplete="new-password" required />
          </label>
          <label className="gw-field gw-span-2">
            Confirm new password
            <input name="confirmPassword" type="password" minLength={12} maxLength={256} autoComplete="new-password" required />
          </label>
          <ErrorMessage error={credentialsState.error} />
          <div className="gw-form-actions gw-span-2"><SubmitButton>Reset username and password</SubmitButton></div>
        </form>
        <Link className="gw-auth-link" href="/auth?mode=login">Back to sign in</Link>
      </section>
    );
  }

  if (mode === "forgot-password" && question) {
    return (
      <section className="gw-panel gw-auth-card">
        <div className="gw-panel-title"><h1>Reset password</h1></div>
        <p className="gw-note">Verify your recovery details to choose a new password.</p>
        <form className="gw-form" action={recoverPassword}>
          <RecoveryFields question={question} />
          <label className="gw-field">
            New password (12 characters minimum)
            <input name="password" type="password" minLength={12} maxLength={256} autoComplete="new-password" required />
          </label>
          <label className="gw-field">
            Confirm new password
            <input name="confirmPassword" type="password" minLength={12} maxLength={256} autoComplete="new-password" required />
          </label>
          <ErrorMessage error={passwordState.error} />
          <div className="gw-form-actions gw-span-2"><SubmitButton>Reset password</SubmitButton></div>
        </form>
        <Link className="gw-auth-link" href="/auth?mode=login">Back to sign in</Link>
      </section>
    );
  }

  return (
    <section className="gw-panel gw-auth-card">
      <div className="gw-panel-title"><h1>Sign in</h1></div>
      {passwordReset ? <p className="gw-preview" role="status">Your account credentials have been updated. Sign in with the new details.</p> : null}
      <form className="gw-form" action={login}>
        <input type="hidden" name="next" value={nextPath} />
        <label className="gw-field gw-span-2">
          Username
          <input name="username" autoComplete="username" required />
        </label>
        <label className="gw-field gw-span-2">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <ErrorMessage error={loginState.error} />
        <div className="gw-form-actions gw-span-2"><SubmitButton>Sign in</SubmitButton></div>
      </form>
      <div className="gw-auth-links">
        <Link className="gw-auth-link" href="/auth?mode=forgot-credentials">Forgot username / reset username and password</Link>
        <Link className="gw-auth-link" href="/auth?mode=forgot-password">Forgot password?</Link>
      </div>
    </section>
  );
}
