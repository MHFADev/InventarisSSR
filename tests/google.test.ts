import { generateKeyPairSync, createSign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyGoogleIdToken } from "../lib/server/google";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as any), kid: "test-kid", alg: "RS256" };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(payload: Record<string, unknown>) {
  const head = b64({ alg: "RS256", kid: "test-kid", typ: "JWT" });
  const body = b64({ iss: "https://accounts.google.com", aud: "client-123",
    exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000),
    sub: "sub-1", email: "Owner@Gmail.com", email_verified: true, name: "Owner", nonce: "n1", ...payload });
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const opts = { clientId: "client-123", jwksOverride: [jwk], expectedNonce: "n1" };

describe("verifyGoogleIdToken", () => {
  it("token valid lolos, email dinormalisasi", async () => {
    const id = await verifyGoogleIdToken(token({}), opts);
    expect(id.email).toBe("owner@gmail.com");
    expect(id.sub).toBe("sub-1");
  });
  it("aud salah / nonce salah / email belum terverifikasi ditolak", async () => {
    await expect(verifyGoogleIdToken(token({ aud: "lain" }), opts)).rejects.toThrow(/bukan untuk aplikasi/);
    await expect(verifyGoogleIdToken(token({ nonce: "x" }), opts)).rejects.toThrow(/Nonce/);
    await expect(verifyGoogleIdToken(token({ email_verified: false }), opts)).rejects.toThrow(/belum terverifikasi/);
  });
  it("tanpa client ID ditolak konfigurasi", async () => {
    await expect(verifyGoogleIdToken(token({}), { clientId: "" })).rejects.toThrow(/belum dikonfigurasi/);
  });
});
