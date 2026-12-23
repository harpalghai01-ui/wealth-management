import { redirect } from "next/navigation";
import { AuthForms } from "@/components/auth-forms";
import { getSecurityQuestion, isAuthConfigured, isAuthenticated } from "@/lib/auth";

type SearchParams = {
  mode?: string;
  next?: string;
  reset?: string;
};

function authMode(mode: string | undefined) {
  if (mode === "forgot-credentials" || mode === "forgot-password" || mode === "setup" || mode === "login") {
    return mode;
  }
  return "login";
}

export default async function AuthPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  if (await isAuthenticated()) redirect("/");
  const query = await searchParams;
  const configured = isAuthConfigured();
  return (
    <div className="gw-auth-layout">
      <div className="gw-auth-intro">
        <p className="gw-greeting">Private workspace</p>
        <h1>Portfolio Manager</h1>
        <p>Sign in to view and manage your personal investment portfolio.</p>
      </div>
      <AuthForms
        configured={configured}
        mode={authMode(query.mode)}
        question={configured ? getSecurityQuestion() : null}
        nextPath={query.next ?? "/"}
        passwordReset={query.reset === "1"}
      />
    </div>
  );
}
