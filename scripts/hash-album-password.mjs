#!/usr/bin/env node

import { randomBytes, webcrypto } from "node:crypto";
import { stdin, stdout } from "node:process";

const iterations = 100000;
const textEncoder = new TextEncoder();

const base64UrlEncode = (bytes) =>
  Buffer.from(bytes)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");

const readHidden = async (prompt) => {
  if (!stdin.isTTY) {
    const chunks = [];

    for await (const chunk of stdin) {
      chunks.push(chunk);
    }

    return Buffer.concat(chunks).toString("utf8").trimEnd();
  }

  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");

  let value = "";

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      stdin.off("data", onData);
    };

    const onData = (char) => {
      if (char === "\u0003") {
        cleanup();
        reject(new Error("Cancelled."));
        return;
      }

      if (char === "\r" || char === "\n") {
        cleanup();
        resolve(value);
        return;
      }

      if (char === "\u007f") {
        value = value.slice(0, -1);
        return;
      }

      value += char;
    };

    stdin.on("data", onData);
  });
};

const password = await readHidden("Album password: ");

if (!password) {
  throw new Error("Password cannot be empty.");
}

const salt = randomBytes(16);
const key = await webcrypto.subtle.importKey("raw", textEncoder.encode(password), "PBKDF2", false, [
  "deriveBits",
]);
const derived = await webcrypto.subtle.deriveBits(
  {
    hash: "SHA-256",
    iterations,
    name: "PBKDF2",
    salt,
  },
  key,
  256,
);

stdout.write(
  `pbkdf2-sha256:${iterations}:${base64UrlEncode(salt)}:${base64UrlEncode(new Uint8Array(derived))}\n`,
);
