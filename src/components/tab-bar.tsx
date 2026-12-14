"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, Bike, Apple, CookingPot, TrendingUp, MessageCircle } from "lucide-react";

const TABS = [
  { href: "/today", label: "Today", Icon: CalendarCheck },
  { href: "/training", label: "Training", Icon: Bike },
  { href: "/nutrition", label: "Nutrition", Icon: Apple },
  { href: "/meals", label: "Meals", Icon: CookingPot },
  { href: "/progress", label: "Progress", Icon: TrendingUp },
  { href: "/coach", label: "Coach", Icon: MessageCircle },
];

export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-[var(--safe-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-[560px] grid-cols-6">
        {TABS.map(({ href, label, Icon }) => {
          const active = path === href || path.startsWith(href + "/");
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-spruce" : "text-slate"}`}>
                <Icon aria-hidden size={22} strokeWidth={active ? 2.4 : 1.8} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
