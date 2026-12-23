"use client";

import { ChartNoAxesCombined, FolderPen, Home, Layers, LineChart, Link2, Moon, Sun, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { logoutAction } from "@/app/auth/actions";
import "./glass-dashboard.css";
import "./ledger.css";

const tabs = [
  { id: "overview", label: "Overview", href: "/", icon: Home },
  { id: "portfolios", label: "Portfolios", href: "/portfolios", icon: Wallet },
  { id: "manage", label: "Manage", href: "/manage", icon: FolderPen },
  { id: "latest-navs", label: "Latest NAVs", href: "/latest-navs", icon: LineChart },
  { id: "integration", label: "Integration", href: "/integration", icon: Link2 },
  { id: "history", label: "History", href: "/history", icon: Layers },
  { id: "reports", label: "Reports", href: "/reports", icon: ChartNoAxesCombined },
] as const;

function activeTab(pathname: string) {
  if (pathname.startsWith("/manage")) return "manage";
  if (pathname.startsWith("/latest-navs")) return "latest-navs";
  if (pathname.startsWith("/integration")) return "integration";
  if (pathname.startsWith("/history")) return "history";
  if (pathname.startsWith("/reports")) return "reports";
  if (pathname === "/") return "overview";
  return "portfolios";
}

export function GlassShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = activeTab(pathname);
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");

  function toggleTheme() {
    const scheme = getComputedStyle(document.documentElement).colorScheme;
    const isDark = scheme === "dark" || (scheme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const root = document.querySelector(".gw-ledger");
    const applied = root ? getComputedStyle(root).colorScheme : scheme;
    const darkNow = applied === "dark" || (applied !== "light" && isDark);
    setTheme(darkNow ? "light" : "dark");
  }

  return (
    <div className="gw-root gw-ledger" data-theme={theme}>
      <aside className="gw-side">
        <Link className="gw-brand" href="/">
          <strong>Portfolio</strong>
        </Link>
        <nav className="gw-side-nav" aria-label="Workspace">
          {tabs.map((tab) => (
            <Link key={tab.id} href={tab.href} aria-current={current === tab.id ? "page" : undefined}>
              <tab.icon size={15} strokeWidth={1.8} aria-hidden="true" />
              {tab.label}
            </Link>
          ))}
        </nav>
        <div className="gw-side-foot">
          <button type="button" onClick={toggleTheme}>
            <Sun className="gw-sun" size={14} aria-hidden="true" />
            <Moon className="gw-moon" size={14} aria-hidden="true" />
            Theme
          </button>
          <form action={logoutAction}>
            <button type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <div className="gw-workspace">
        <main className="gw-main">
          <div className="gw-view">{children}</div>
        </main>
      </div>
    </div>
  );
}
