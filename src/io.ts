import { randomUUID } from "node:crypto";
import {
  closeSync, fsyncSync, linkSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import type { RatchetBaseline } from "./product.js";

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function lockError(lock: string, pid?: number): Error {
  const holder = pid === undefined ? "another process" : `process ${pid}`;
  return new Error(
    `Baseline is locked by ${holder}: ${lock}. Wait for that process to finish or remove the lock if it is no longer running.`,
  );
}

function readLock(lock: string): string | undefined {
  try {
    return readFileSync(lock, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function lockPid(contents: string): number | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
  const pid = (parsed as Record<string, unknown>).pid;
  return typeof pid === "number" && Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

function createLock(lock: string): number {
  const fd = openSync(lock, "wx", 0o600);
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
    fsyncSync(fd);
  } catch (error) {
    closeSync(fd);
    rmSync(lock, { force: true });
    throw error;
  }
  return fd;
}

/**
 * Acquire the baseline lock, recovering it once only when its recorded PID is
 * provably dead. A live holder or an unrecognized lock is never removed.
 */
function acquireLock(lock: string): number {
  try {
    return createLock(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }

  const contents = readLock(lock);
  if (contents === undefined) return createLock(lock);
  const pid = lockPid(contents);
  if (pid === undefined) {
    throw new Error(
      `Baseline lock is unrecognized: ${lock}. Remove it only if no other RatchetStrap process is writing the baseline.`,
    );
  }

  let alive = true;
  try {
    process.kill(pid, 0);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") alive = false;
  }
  if (alive) throw lockError(lock, pid);

  rmSync(lock, { force: true });
  try {
    return createLock(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const retryContents = readLock(lock);
    throw lockError(lock, retryContents === undefined ? undefined : lockPid(retryContents));
  }
}

/** null creates a new file; a string replaces only that exact existing revision. */
export function writeBaseline(path: string, baseline: RatchetBaseline, expected: string | null): void {
  const lock = `${path}.lock`;
  const lockFd = acquireLock(lock);
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    if (expected !== null && readFileSync(path, "utf8") !== expected) {
      throw new Error("Baseline changed during this run; rerun against the latest baseline");
    }
    const mode = expected === null ? 0o644 : statSync(path).mode & 0o777;
    const fd = openSync(temporary, "wx", mode);
    try {
      writeFileSync(fd, `${JSON.stringify(baseline, null, 2)}\n`);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (expected === null) linkSync(temporary, path);
    else renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
    closeSync(lockFd);
    rmSync(lock, { force: true });
  }
}
