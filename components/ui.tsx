"use client";
import type { ReactNode } from "react";
import { X } from "@coolicons/react/line/regular";

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-teal-ssr px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-dark disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-hairline bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:bg-teal-soft disabled:cursor-not-allowed disabled:opacity-50";
export const btnDanger =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-alert/30 bg-alert-soft px-4 py-2 text-sm font-semibold text-alert transition hover:bg-alert hover:text-white disabled:opacity-50";
export const inputCls =
  "min-h-11 w-full rounded-[10px] border border-hairline bg-white px-3 py-2 text-sm text-ink placeholder:text-muted-ssr";
export const labelCls = "mb-1 block text-xs font-semibold tracking-wide text-muted-ssr uppercase";
export const cardCls = "min-w-0 overflow-hidden rounded-[14px] border border-hairline bg-white p-4 sm:p-5";

export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {sub ? <p className="mt-1 max-w-2xl text-sm text-muted-ssr">{sub}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

export function Badge({ tone, children }: { tone: "teal" | "red" | "amber" | "gray" | "ink"; children: ReactNode }) {
  const tones = {
    teal: "bg-teal-soft text-teal-dark",
    red: "bg-alert-soft text-alert",
    amber: "bg-amber-soft text-amber-ssr",
    gray: "bg-paper text-muted-ssr",
    ink: "bg-ink text-white",
  } as const;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Empty({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="rounded-[14px] border border-dashed border-hairline bg-white px-4 py-10 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {sub ? <p className="mx-auto mt-1 max-w-md text-sm text-muted-ssr">{sub}</p> : null}
    </div>
  );
}

export function SkeletonPage() {
  return (
    <div aria-label="Memuat" className="space-y-4">
      <div className="skeleton h-9 w-56 max-w-full" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}
      </div>
      <div className="skeleton h-64" />
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-[16px] bg-white p-5 sm:rounded-[16px] ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-hairline text-ink hover:bg-paper">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 rounded-[10px] border-l-4 border-alert bg-alert-soft px-4 py-3 text-sm font-medium text-alert">
      {message}
    </div>
  );
}
