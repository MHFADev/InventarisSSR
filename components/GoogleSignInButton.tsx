"use client";
/** GIS di domain sendiri, pola web PKL. Tanpa Client ID / script gagal:
 *  tombol fallback berpesan jelas; login email tetap jalan. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@coolicons/react";

type CredentialResponse = { credential?: string };
declare global {
  interface Window { google?: { accounts: { id: {
    initialize: (c: Record<string, unknown>) => void;
    renderButton: (p: HTMLElement, o: Record<string, unknown>) => void;
  } } } }
}
let gisPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => { gisPromise = null; reject(new Error("gis")); };
    document.head.appendChild(s);
  });
  return gisPromise;
}
async function noncePair() {
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)),
    (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest),
    (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}
const GLogo = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
);

export function GoogleSignInButton({ onCredential, onError }: {
  onCredential: (credential: string, rawNonce: string) => Promise<string | null>;
  onError: (m: string | null) => void;
}) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const ref = useRef<HTMLDivElement>(null);
  const rawNonce = useRef("");
  const [mode, setMode] = useState<"gis" | "fallback">(clientId ? "gis" : "fallback");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const handle = useCallback(async (r: CredentialResponse) => {
    if (!r.credential) { onError("Login Google dibatalkan. Coba lagi bila ingin masuk dengan Google."); setAttempt(a => a + 1); return; }
    setBusy(true); onError(null);
    const err = await onCredential(r.credential, rawNonce.current);
    setBusy(false);
    if (err) { onError(err); setAttempt(a => a + 1); }
  }, [onCredential, onError]);

  useEffect(() => {
    if (!clientId || mode !== "gis") return;
    let cancelled = false;
    (async () => {
      try {
        await loadGis();
        const { raw, hashed } = await noncePair();
        if (cancelled || !ref.current || !window.google) return;
        rawNonce.current = raw;
        window.google.accounts.id.initialize({
          client_id: clientId, nonce: hashed, callback: handle,
          auto_select: false, cancel_on_tap_outside: true,
        });
        const width = Math.min(400, Math.max(240, Math.floor(ref.current.clientWidth) || 320));
        ref.current.innerHTML = "";
        window.google.accounts.id.renderButton(ref.current, {
          type: "standard", theme: "outline", size: "large",
          text: "continue_with", shape: "rectangular",
          logo_alignment: "left", locale: "id", width,
        });
      } catch {
        if (!cancelled) { setMode("fallback"); onError("Tombol Google gagal dimuat. Masuk dengan email dan kata sandi."); }
      }
    })();
    return () => { cancelled = true; };
  }, [clientId, mode, attempt, handle, onError]);

  if (mode === "fallback") return (
    <button type="button" disabled={busy}
      onClick={() => onError("Login Google belum dikonfigurasi di server (NEXT_PUBLIC_GOOGLE_CLIENT_ID kosong). Masuk dengan email dan kata sandi, atau hubungi admin.")}
      className="flex min-h-13 w-full items-center justify-center gap-2.5 rounded-[14px] border border-hairline bg-white px-4 py-3 text-sm font-semibold text-ink">
      {busy ? <Spinner size={20} className="animate-spin" aria-hidden /> : <GLogo />}
      Lanjutkan dengan Google
    </button>
  );
  return (
    <div className="relative min-h-11">
      <div ref={ref} aria-label="Lanjutkan dengan Google"
        className={`flex justify-center ${busy ? "pointer-events-none opacity-55" : ""}`} />
      {busy && <div role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-sm font-semibold text-ink">
        <Spinner size={20} className="animate-spin" aria-hidden /> Memproses...</div>}
    </div>
  );
}
