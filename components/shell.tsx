"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Archive, ArrowLeftRight, ChartBarVertical, ClipboardCheck, FileText,
  History, House, LogOut, Menu, Package, QrCode, Settings, Users, X,
} from "@coolicons/react/duotone/round";
import { useStore } from "@/lib/store";
import { canViewAudit } from "@/lib/rules";
import { roleLabel, type Role } from "@/lib/types";
import { SkeletonPage } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", Icon: House },
  { href: "/barang", label: "Barang", Icon: Package },
  { href: "/stok", label: "Stok", Icon: ArrowLeftRight },
  { href: "/pinjam", label: "Pinjam", Icon: Archive },
  { href: "/opname", label: "Opname", Icon: ClipboardCheck },
  { href: "/label", label: "Label & Scan", Icon: QrCode },
  { href: "/laporan", label: "Laporan", Icon: FileText },
  { href: "/audit", label: "Audit Log", Icon: History, auditOnly: true },
  { href: "/pengguna", label: "Pengguna", Icon: Users },
  { href: "/pengaturan", label: "Pengaturan", Icon: Settings },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const { mode, loading, user, signOut, demoRole, setDemoRole, error } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user && pathname !== "/login") router.replace("/login");
  }, [loading, user, pathname, router]);

  if (pathname === "/login") return <>{children}</>;

  const nav = NAV.filter((n) => !("auditOnly" in n && n.auditOnly) || (user && canViewAudit(user.role)));
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const navLinks = (onClick?: () => void) => (
    <nav aria-label="Navigasi utama" className="space-y-1">
      {nav.map(({ href, label, Icon }) => (
        <Link key={href} href={href} onClick={onClick}
          aria-current={isActive(href) ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium transition ${
            isActive(href) ? "bg-teal-soft text-teal-dark" : "text-muted-ssr hover:bg-paper hover:text-ink"}`}>
          <Icon size={20} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:flex">
      {/* Sidebar desktop */}
      <aside className="no-print sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-hairline bg-white px-4 py-5 lg:flex">
        <div className="mb-6 px-2">
          <p className="text-base font-bold tracking-tight text-ink">Inventaris SSR</p>
          <p className="mt-0.5 text-xs text-muted-ssr">Politeknik SSR</p>
        </div>
        <div className="flex-1 overflow-y-auto">{navLinks()}</div>
        <div className="mt-4 border-t border-hairline pt-4">
          <p className="truncate px-2 text-sm font-semibold text-ink">{user?.full_name ?? "-"}</p>
          <p className="truncate px-2 text-xs text-muted-ssr">
            {user ? `${user.email} · ${roleLabel[user.role]}` : ""}
          </p>
          <button type="button" onClick={async () => { await signOut(); router.replace("/login"); }}
            className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium text-muted-ssr hover:bg-paper hover:text-ink">
            <LogOut size={20} aria-hidden /> Keluar
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Topbar mobile */}
        <header className="no-print sticky top-0 z-40 flex min-h-14 items-center justify-between gap-3 border-b border-hairline bg-white/95 px-4 py-2 backdrop-blur lg:hidden">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">Inventaris SSR</p>
            <p className="truncate text-xs text-muted-ssr">
              {user ? `${user.full_name} · ${roleLabel[user.role]}` : "Politeknik SSR"}
            </p>
          </div>
          <button type="button" aria-label={menuOpen ? "Tutup menu" : "Buka menu"}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-ink hover:bg-paper">
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </header>
        {menuOpen ? (
          <div className="no-print border-b border-hairline bg-white px-4 pb-4 lg:hidden">
            {navLinks(() => setMenuOpen(false))}
            <button type="button" onClick={async () => { await signOut(); router.replace("/login"); }}
              className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium text-muted-ssr hover:bg-paper hover:text-ink">
              <LogOut size={20} aria-hidden /> Keluar
            </button>
          </div>
        ) : null}

        {mode === "demo" ? (
          <div className="no-print border-b border-amber-ssr/30 bg-amber-soft px-4 py-2.5 sm:px-6">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-sm font-semibold text-amber-ssr">
                Mode Demo Lokal — data contoh di browser ini, bukan data inventaris asli.
              </p>
              <label className="flex items-center gap-2 text-sm text-ink">
                <span className="font-medium">Nilai sebagai role</span>
                <select aria-label="Role demo" value={demoRole}
                  onChange={(e) => setDemoRole(e.target.value as Role)}
                  className="min-h-11 rounded-[10px] border border-hairline bg-white px-3 py-2 text-sm font-semibold">
                  {(Object.keys(roleLabel) as Role[]).map((r) => (
                    <option key={r} value={r}>{roleLabel[r]}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        ) : null}

        <main className="print-area mx-auto w-full max-w-6xl px-4 py-5 pb-24 sm:px-6 lg:pb-8">
          {error ? (
            <div role="alert" className="mb-4 rounded-[10px] border-l-4 border-alert bg-alert-soft px-4 py-3 text-sm font-medium text-alert">
              {error}
            </div>
          ) : null}
          {loading || !user ? <SkeletonPage /> : children}
        </main>

        {/* Bottom nav mobile */}
        <nav aria-label="Navigasi bawah"
          className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-hairline bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {[
            { href: "/", label: "Beranda", Icon: House },
            { href: "/barang", label: "Barang", Icon: Package },
            { href: "/label", label: "Scan", Icon: QrCode },
            { href: "/pinjam", label: "Pinjam", Icon: Archive },
            { href: "/laporan", label: "Laporan", Icon: ChartBarVertical },
          ].map(({ href, label, Icon }) => (
            <Link key={href} href={href}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-semibold ${
                isActive(href) ? "text-teal-ssr" : "text-muted-ssr"}`}>
              <Icon size={22} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
