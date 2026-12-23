import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { GlassShell } from "@/components/ui/glass-shell";
import { isAuthenticated } from "@/lib/auth";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = (await headers()).get("x-app-pathname");
  if (pathname === "/auth") {
    return (
      <div className="gw-root gw-ledger gw-auth-root" data-theme="system">
        <main className="gw-main"><div className="gw-view">{children}</div></main>
      </div>
    );
  }
  if (!(await isAuthenticated())) redirect("/auth");
  if (pathname === "/mobile") return children;
  return <GlassShell>{children}</GlassShell>;
}
