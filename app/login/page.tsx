"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Package } from "@coolicons/react/duotone/round";
import { useStore } from "@/lib/store";
import { roleLabel, type Role } from "@/lib/types";
import { btnPrimary, ErrorNote, Field, inputCls } from "@/components/ui";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";

export default function LoginPage() {
  const { mode, user, loading, signIn, signInGoogle, setDemoRole } = useStore();
  const router = useRouter();
  const [email, setEmail] = useState("");
  useEffect(() => { if (!loading) setEmail((e) => e || (mode === "demo" ? "owner@demo.ssr" : "")); }, [loading, mode]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dari APK (?app=1): sesudah login web sukses, minta token sekali
  // pakai lalu kembali ke aplikasi lewat deep link inventaris://auth.
  const fromApp = typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("app") === "1";
  const backToApp = async (): Promise<boolean> => {
    if (!fromApp) return false;
    try {
      const res = await fetch("/api/auth/app-token", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.token) { setError(body.error ?? "Gagal membuat token aplikasi."); return true; }
      window.location.href = `inventaris://auth?token=${encodeURIComponent(body.token)}`;
      return true;
    } catch { setError("Gagal membuat token aplikasi. Periksa koneksi."); return true; }
  };

  useEffect(() => {
    if (loading || !user) return;
    if (fromApp) { void backToApp(); } else router.replace("/");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, router]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-md rounded-[16px] border border-hairline bg-white shadow-sm p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-teal-soft text-teal-ssr">
            <Package size={26} aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-ink">Inventaris SSR</h1>
            <p className="text-sm text-muted-ssr">Politeknik SSR</p>
          </div>
        </div>

        {mode === "demo" ? (
          <div className="mb-5 rounded-[10px] border border-amber-ssr/30 bg-amber-soft px-4 py-3 text-sm text-amber-ssr">
            <strong>Mode Demo Lokal.</strong> DATABASE_URL server belum diisi, jadi aplikasi
            memakai data contoh di browser ini. Masuk tanpa password asli, lalu
            ganti role dari banner untuk menilai akses owner/admin/staff/viewer.
          </div>
        ) : (
          <p className="mb-5 text-sm text-muted-ssr">
            {fromApp
              ? "Login untuk aplikasi Inventaris: masuk dengan Google, lalu kamu otomatis kembali ke aplikasi."
              : "Masuk dengan akun inventaris yang dibuat owner/admin inventaris. Akun PKL tidak otomatis bisa masuk inventaris."}
          </p>
        )}

        <ErrorNote message={error} />
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true); setError(null);
            const err = await signIn(email, password);
            setBusy(false);
            if (err) setError(err);
            else if (!(await backToApp())) router.replace("/");
          }}
        >
          <Field label="Email">
            <input type="email" required autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} className={inputCls}
              placeholder={mode === "demo" ? "owner@demo.ssr" : "nama@politeknikssr.ac.id"} />
          </Field>
          <Field label={mode === "demo" ? "Password (demo: bebas)" : "Password"}>
            <input type="password" required={mode === "neon"} autoComplete="current-password"
              value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </Field>
          <button type="submit" disabled={busy} className={`${btnPrimary} w-full`}>
            {busy ? "Memproses..." : "Masuk"}
          </button>
        </form>

        {mode === "neon" ? (
          <>
            <div className="my-5 flex items-center gap-3 text-xs font-semibold tracking-wide text-muted-ssr uppercase">
              <span className="h-px flex-1 bg-hairline" /> atau <span className="h-px flex-1 bg-hairline" />
            </div>
            <GoogleSignInButton
              onError={setError}
              onCredential={async (credential, nonce) => {
                const err = await signInGoogle(credential, nonce);
                if (!err && !(await backToApp())) router.replace("/");
                return err;
              }}
            />
            <p className="mt-3 text-center text-xs text-muted-ssr">
              Login Google hanya untuk email yang sudah diberi akses inventaris.
            </p>
          </>
        ) : null}

        {mode === "demo" ? (
          <div className="mt-6 border-t border-hairline pt-4">
            <p className="mb-2 text-xs font-semibold tracking-wide text-muted-ssr uppercase">
              Masuk cepat sebagai
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(roleLabel) as Role[]).map((r) => (
                <button key={r} type="button"
                  onClick={() => { setDemoRole(r); router.replace("/"); }}
                  className="min-h-11 rounded-[10px] border border-hairline px-3 py-2 text-sm font-semibold text-ink hover:bg-teal-soft">
                  {roleLabel[r]} demo
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
