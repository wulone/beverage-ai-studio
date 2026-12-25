import fs from "node:fs";
import path from "node:path";

const ENV_LOCAL_FILENAME = ".env.local";

function getEnvLocalPath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ENV_LOCAL_FILENAME);
}

/**
 * Parses a single key from `.env.local` if it exists on disk.
 * Used as a live fallback so token updates written at runtime are visible
 * immediately even across workers without a server restart.
 */
export function readEnvLocalValue(key: string): string | undefined {
  try {
    const envPath = getEnvLocalPath();
    if (!fs.existsSync(envPath)) return undefined;
    const raw = fs.readFileSync(envPath, "utf8");
    const lines = raw.split(/\r?\n/);
    const keyRegex = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)$`);
    let found: string | undefined;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = trimmed.match(keyRegex);
      if (match) {
        let value = (match[1] || "").trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        if (value) found = value;
      }
    }
    return found;
  } catch {
    return undefined;
  }
}

const DISK_FIRST_KEYS = new Set([
  "GOOGLE_REFRESH_TOKEN",
  "GOOGLE_ACCESS_TOKEN",
  "GOOGLE_ACCESS_TOKEN_EXPIRY",
]);

/**
 * Reads an environment variable. For mutable OAuth tokens, reads `.env.local`
 * on disk FIRST so newly re-authorized tokens take effect immediately across
 * all Next.js/PM2 workers without being masked by a stale `process.env` value
 * loaded at process startup.
 */
export function getRuntimeEnv(key: string): string | undefined {
  if (DISK_FIRST_KEYS.has(key)) {
    const onDisk = readEnvLocalValue(key)?.trim();
    if (onDisk) {
      process.env[key] = onDisk;
      return onDisk;
    }
    const inMemory = process.env[key]?.trim();
    return inMemory || undefined;
  }

  const inMemory = process.env[key]?.trim();
  if (inMemory) return inMemory;
  const onDisk = readEnvLocalValue(key)?.trim();
  if (onDisk) {
    process.env[key] = onDisk;
    return onDisk;
  }
  return undefined;
}

/**
 * Safely writes or updates a single `KEY=VALUE` entry in `.env.local` on disk
 * (deduplicating any older duplicate lines for the same key) AND updates
 * `process.env[key]` immediately in memory so no server restart is needed.
 *
 * Security: Never logs the value.
 */
export function upsertEnvLocalValue(key: string, value: string): void {
  const sanitizedValue = value.replace(/[\r\n]/g, "").trim();
  process.env[key] = sanitizedValue;

  const envPath = getEnvLocalPath();
  let existingContent = "";
  if (fs.existsSync(envPath)) {
    existingContent = fs.readFileSync(envPath, "utf8");
  }

  const removeRegex = new RegExp(
    `^\\s*(?:export\\s+)?${key}\\s*=.*(?:\\r?\\n)?`,
    "gm"
  );
  const cleanedContent = existingContent.replace(removeRegex, "");
  const replacementLine = `${key}=${sanitizedValue}`;
  const needsNewline =
    cleanedContent.length > 0 && !cleanedContent.endsWith("\n");
  const nextContent = `${cleanedContent}${needsNewline ? "\n" : ""}${replacementLine}\n`;

  const tmpPath = `${envPath}.tmp`;
  fs.writeFileSync(tmpPath, nextContent, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, envPath);
}

/**
 * Removes a key from `process.env` and `.env.local` (e.g. clearing an expired
 * cached access token when Google returns `invalid_grant`).
 */
export function removeEnvLocalValue(key: string): void {
  delete process.env[key];
  try {
    const envPath = getEnvLocalPath();
    if (!fs.existsSync(envPath)) return;
    const existingContent = fs.readFileSync(envPath, "utf8");
    const lineRegex = new RegExp(`^\\s*${key}\\s*=.*(?:\\r?\\n)?`, "gm");
    const nextContent = existingContent.replace(lineRegex, "");
    if (nextContent !== existingContent) {
      const tmpPath = `${envPath}.tmp`;
      fs.writeFileSync(tmpPath, nextContent, { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmpPath, envPath);
    }
  } catch {
    // Non-fatal cleanup error
  }
}
