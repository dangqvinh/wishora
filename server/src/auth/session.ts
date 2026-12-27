import { SignJWT, jwtVerify } from "jose";

const cookieName = "wishora_session";

export interface SessionIdentity {
  email: string;
  sub: string;
}

function secretKey(secret: string): Uint8Array {
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  }

  return new TextEncoder().encode(secret);
}

export async function createSessionToken(
  identity: SessionIdentity,
  secret: string,
  maxAgeSeconds: number,
): Promise<string> {
  return new SignJWT({ email: identity.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.sub)
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(secretKey(secret));
}

export async function readSessionToken(
  token: string,
  secret: string,
): Promise<SessionIdentity | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(secret), {
      algorithms: ["HS256"],
    });
    if (typeof payload.email !== "string" || typeof payload.sub !== "string") {
      return null;
    }

    return { email: payload.email, sub: payload.sub };
  } catch {
    return null;
  }
}

export { cookieName };
