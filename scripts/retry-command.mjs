import { spawn } from "node:child_process";

const [, , attemptsValue, delayValue, ...command] = process.argv;
const attempts = Number(attemptsValue);
const delayMs = Number(delayValue);

if (
  !Number.isInteger(attempts) ||
  attempts < 1 ||
  !Number.isInteger(delayMs) ||
  delayMs < 0 ||
  command.length === 0
) {
  console.error("Usage: node scripts/retry-command.mjs <attempts> <delay-ms> <command> [...args]");
  process.exit(2);
}

const sleep = (durationMs) => new Promise((resolve) => setTimeout(resolve, durationMs));

const runOnce = () =>
  new Promise((resolve) => {
    const child = spawn(command[0], command.slice(1), {
      env: process.env,
      shell: false,
      stdio: "inherit",
    });

    child.on("close", (code) => resolve(code ?? 1));
    child.on("error", (error) => {
      console.error(error);
      resolve(1);
    });
  });

for (let attempt = 1; attempt <= attempts; attempt += 1) {
  // eslint-disable-next-line no-await-in-loop
  const code = await runOnce();

  if (code === 0) {
    process.exit(0);
  }

  if (attempt < attempts) {
    console.error(`Command failed with exit code ${code}. Retrying ${attempt + 1}/${attempts}...`);
    // eslint-disable-next-line no-await-in-loop
    await sleep(delayMs);
  }
}

process.exit(1);
