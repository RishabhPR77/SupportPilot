import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ResetDemoButton } from "@/components/AgentButtons";
import { NavLinks } from "@/components/NavLinks";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getAiConfig } from "@/lib/agent/config";
import { countPendingApprovals } from "@/lib/approvals";
import "./globals.css";

export const metadata: Metadata = {
  title: "SupportPilot",
  description: "AI customer support agent with human approval for risky actions",
};

// Every page reads live data from SQLite.
export const dynamic = "force-dynamic";

// Runs before paint: apply the saved theme (or the OS preference) to avoid a flash.
const themeScript = `(function(){try{var t=localStorage.getItem('supportpilot:theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  const ai = getAiConfig();
  const pending = countPendingApprovals();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="flex min-h-screen flex-col md:flex-row">
          <aside className="flex shrink-0 flex-col gap-4 border-b border-zinc-200 bg-white p-4 md:sticky md:top-0 md:h-screen md:w-64 md:border-r md:border-b-0 dark:border-zinc-800 dark:bg-zinc-900">
            <Link href="/tickets" className="flex items-center gap-2.5 px-2 py-1">
              <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.27 3.13A59.77 59.77 0 0 1 21.49 12 59.77 59.77 0 0 1 3.27 20.88L6 12Zm0 0h7.5" />
                </svg>
              </span>
              <span>
                <span className="block text-base font-semibold leading-tight">SupportPilot</span>
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">AI support, human approved</span>
              </span>
            </Link>

            <NavLinks pendingApprovals={pending} />

            <div className="mt-auto hidden space-y-1 md:block">
              <div className="mb-3 rounded-lg border border-zinc-200 px-3 py-2.5 text-xs dark:border-zinc-800">
                <p className="font-medium text-zinc-500 dark:text-zinc-400">AI engine</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-semibold">
                  <span className={`size-2 rounded-full ${ai.provider === "demo" ? "bg-amber-500" : "bg-emerald-500"}`} />
                  {ai.label}
                </p>
              </div>
              <ThemeToggle />
              <ResetDemoButton />
            </div>
          </aside>

          <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
