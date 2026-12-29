import "server-only";
import { randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { db } from "./db";
import { required } from "./env";

const COOKIE = "everkeep_session";
const WEEK = 60 * 60 * 24 * 7;
const key = () => {
  const s = required("SESSION_SECRET");
  if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(s);
};

export async function startSession(userId: string) {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId)
    .setIssuedAt().setExpirationTime(`${WEEK}s`).sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: WEEK,
  });
}
export const endSession = async () => void (await cookies()).delete(COOKIE);

export async function sessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    return (await jwtVerify(token, key(), { algorithms: ["HS256"] })).payload.sub ?? null;
  } catch {
    return null;
  }
}

export type NoncePurpose = "signin" | "link_solana";

/** The exact text a wallet signs. Rebuilt on the server at verification, never taken from the client. */
export function authMessage(purpose: NoncePurpose, address: string, nonce: string) {
  const host = new URL(required("NEXT_PUBLIC_APP_URL")).host;
  const what = purpose === "signin" ? "Sign in to Everkeep." : "Link this Solana wallet to my Everkeep account.";
  return `${host} asks you to confirm:\n\n${what}\n\nThis is free and does not move any money.\n\nWallet: ${address}\nCode: ${nonce}`;
}

/** `subject` binds the nonce to one address (and, when linking, to one signed-in user). */
export async function issueNonce(purpose: NoncePurpose, subject: string) {
  const nonce = randomBytes(16).toString("hex");
  await db()`insert into auth_nonces (nonce, purpose, subject, expires_at)
             values (${nonce}, ${purpose}, ${subject}, now() + interval '10 minutes')`;
  return nonce;
}
export async function consumeNonce(purpose: NoncePurpose, subject: string, nonce: string) {
  const rows = await db()`update auth_nonces set used_at = now()
    where nonce = ${nonce} and purpose = ${purpose} and subject = ${subject} and used_at is null and expires_at > now()
    returning nonce`;
  return rows.length === 1;
}
