import { createPublicKey, createVerify } from "node:crypto";
import { ApiError } from "./db";

/**
 * Verifikasi Google ID token (GIS) di server, pola sama web PKL:
 * signature RS256 terhadap JWKS Google, iss, aud =
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID, exp/iat, email_verified, nonce.
 * Role/akses TIDAK PERNAH diambil dari token — hanya inv_profiles.
 */
export interface GoogleIdentity { sub: string; email: string; name: string; picture?: string }
interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
let jwksCache: { keys: Jwk[]; expiresAt: number } | null = null;

async function fetchJwks(): Promise<Jwk[]> {
  if (jwksCache && jwksCache.expiresAt > Date.now()) return jwksCache.keys;
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", { cache: "no-store" });
  if (!res.ok) throw new ApiError(502, "Gagal mengambil kunci publik Google.");
  const body = (await res.json()) as { keys: Jwk[] };
  const maxAge = Number((res.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] ?? 3600);
  jwksCache = { keys: body.keys, expiresAt: Date.now() + maxAge * 1000 };
  return body.keys;
}
const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export async function verifyGoogleIdToken(
  idToken: string,
  opts?: { expectedNonce?: string; jwksOverride?: Jwk[]; clientId?: string },
): Promise<GoogleIdentity> {
  const clientId = opts?.clientId ?? process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) throw new ApiError(503, "Login Google belum dikonfigurasi (NEXT_PUBLIC_GOOGLE_CLIENT_ID kosong).");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new ApiError(401, "Token Google tidak valid.");
  const [headerB64, payloadB64, signatureB64] = parts;
  let header: any, payload: any;
  try {
    header = JSON.parse(b64url(headerB64).toString("utf8"));
    payload = JSON.parse(b64url(payloadB64).toString("utf8"));
  } catch { throw new ApiError(401, "Token Google tidak valid."); }
  if (header.alg !== "RS256" || !header.kid) throw new ApiError(401, "Token Google tidak valid.");
  const keys = opts?.jwksOverride ?? (await fetchJwks());
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new ApiError(401, "Kunci penandatangan Google tidak dikenal.");
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  if (!verifier.verify(createPublicKey({ key: jwk as any, format: "jwk" }), b64url(signatureB64)))
    throw new ApiError(401, "Tanda tangan token Google tidak valid.");
  const nowS = Math.floor(Date.now() / 1000);
  if (!["accounts.google.com", "https://accounts.google.com"].includes(payload.iss))
    throw new ApiError(401, "Issuer token Google tidak valid.");
  if (payload.aud !== clientId) throw new ApiError(401, "Token Google bukan untuk aplikasi ini.");
  if (typeof payload.exp !== "number" || payload.exp < nowS)
    throw new ApiError(401, "Token Google sudah kedaluwarsa, coba lagi.");
  if (typeof payload.iat === "number" && payload.iat > nowS + 300)
    throw new ApiError(401, "Token Google tidak valid.");
  if (opts?.expectedNonce && payload.nonce !== opts.expectedNonce)
    throw new ApiError(401, "Nonce login Google tidak cocok, coba lagi.");
  if (!payload.sub || !payload.email || payload.email_verified !== true)
    throw new ApiError(401, "Email Google belum terverifikasi.");
  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    name: String(payload.name || payload.email.split("@")[0]),
    picture: payload.picture ? String(payload.picture) : undefined,
  };
}
