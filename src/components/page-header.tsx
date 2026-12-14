import Link from "next/link";
import { Settings } from "lucide-react";

export function PageHeader({ title, sub, settings = true, children }: { title: string; sub?: string; settings?: boolean; children?: React.ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 pb-2 pt-2">
      <div>
        <h1 className="text-[2rem]">{title}</h1>
        {sub && <p className="hint mt-0.5">{sub}</p>}
      </div>
      <div className="flex items-center gap-1 pt-1">
        {children}
        {settings && (
          <Link href="/settings" aria-label="Settings" className="grid h-11 w-11 place-items-center rounded-full text-slate hover:bg-wash">
            <Settings size={22} aria-hidden />
          </Link>
        )}
      </div>
    </header>
  );
}
