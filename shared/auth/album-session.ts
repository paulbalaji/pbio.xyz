import { getAlbumAuthCookieName } from "./cookies";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const sessionMaxAgeSeconds = 60 * 60 * 24 * 7;

export type AlbumAuthEnv = {
  ALBUM_AUTH_SECRET?: string;
};

const base64UrlEncode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const base64UrlDecode = (value: string) => {
  const padded = `${value.replaceAll("-", "+").replaceAll("_", "/")}${"=".repeat((4 - (value.length % 4)) % 4)}`;
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const constantTimeEqual = (left: Uint8Array, right: Uint8Array) => {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }

  return difference === 0;
};

const sign = async (secret: string, payload: string) => {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, textEncoder.encode(payload));

  return base64UrlEncode(new Uint8Array(signature));
};

const passwordVersion = async (passwordHash: string) => {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(passwordHash));

  return base64UrlEncode(new Uint8Array(digest)).slice(0, 22);
};

const getCookie = (request: Request, name: string) => {
  const header = request.headers.get("Cookie");

  if (!header) {
    return undefined;
  }

  return header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
};

export const createAlbumSessionCookie = async (
  slug: string,
  passwordHash: string,
  env: AlbumAuthEnv,
) => {
  if (!env.ALBUM_AUTH_SECRET) {
    throw new Error("ALBUM_AUTH_SECRET is required for password album sessions.");
  }

  const expiresAt = Math.floor(Date.now() / 1000) + sessionMaxAgeSeconds;
  const payload = `${slug}.${await passwordVersion(passwordHash)}.${expiresAt}`;
  const token = `${base64UrlEncode(textEncoder.encode(payload))}.${await sign(env.ALBUM_AUTH_SECRET, payload)}`;
  const cookieName = getAlbumAuthCookieName(slug);

  return `${cookieName}=${token}; Path=/; Max-Age=${sessionMaxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
};

export const verifyAlbumSession = async (
  slug: string,
  passwordHash: string | undefined,
  request: Request,
  env: AlbumAuthEnv,
) => {
  if (!env.ALBUM_AUTH_SECRET) {
    return false;
  }

  if (!passwordHash) {
    return false;
  }

  const token = getCookie(request, getAlbumAuthCookieName(slug));
  const [encodedPayload, signature] = token?.split(".") ?? [];

  if (!encodedPayload || !signature) {
    return false;
  }

  let payload: string;

  try {
    payload = textDecoder.decode(base64UrlDecode(encodedPayload));
  } catch {
    return false;
  }

  const [sessionSlug, sessionPasswordVersion, expiresAtValue] = payload.split(".");
  const expiresAt = Number(expiresAtValue);

  if (
    sessionSlug !== slug ||
    sessionPasswordVersion !== (await passwordVersion(passwordHash)) ||
    !Number.isFinite(expiresAt) ||
    expiresAt < Math.floor(Date.now() / 1000)
  ) {
    return false;
  }

  const expectedSignature = await sign(env.ALBUM_AUTH_SECRET, payload);

  return constantTimeEqual(textEncoder.encode(signature), textEncoder.encode(expectedSignature));
};

const parseAlbumPasswordHash = (passwordHash: string) => {
  const [algorithm, iterationValue, saltValue, hashValue, extra] = passwordHash.split(":");

  if (algorithm !== "pbkdf2-sha256") {
    return undefined;
  }

  const iterations = Number(iterationValue);

  if (
    !Number.isInteger(iterations) ||
    iterations < 10_000 ||
    iterations > 100_000 ||
    extra !== undefined ||
    !/^[A-Za-z0-9_-]{22}$/.test(saltValue ?? "") ||
    !/^[A-Za-z0-9_-]{43}$/.test(hashValue ?? "")
  ) {
    return undefined;
  }

  return { iterations, salt: base64UrlDecode(saltValue), hash: base64UrlDecode(hashValue) };
};

export const isAlbumPasswordHash = (passwordHash: string) =>
  parseAlbumPasswordHash(passwordHash) !== undefined;

export const verifyPasswordHash = async (password: string, passwordHash: string) => {
  const parsed = parseAlbumPasswordHash(passwordHash);

  if (!parsed) {
    return false;
  }

  const key = await crypto.subtle.importKey("raw", textEncoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: parsed.salt,
      iterations: parsed.iterations,
    },
    key,
    256,
  );

  return constantTimeEqual(new Uint8Array(derived), parsed.hash);
};
