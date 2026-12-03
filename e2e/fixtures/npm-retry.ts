/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setTimeout as delay } from "node:timers/promises";

import type { NpmAttempt } from "./npm-attempt.ts";

export class NpmRetry {
  public static readonly PAUSES: readonly number[] = [5000, 30000, 60000];
  public static readonly LIMIT: number = 600000;
  private static readonly ERROR_CODE: RegExp = /^\d+ error code (ETIMEDOUT|ECONNRESET)\r?$/m;
  private static readonly READ: RegExp = /^\d+ error (syscall read|network aborted)\r?$/m;
  private static readonly IDLE: RegExp = /^\d+ error code EIDLETIMEOUT\r?$/m;
  private static readonly REQUEST: RegExp = /^\d+ http fetch /;
  private static readonly REQUEST_LINES: number = 5;

  public static isDropped(log: string): boolean {
    return NpmRetry.IDLE.test(log) || (NpmRetry.ERROR_CODE.test(log) && NpmRetry.READ.test(log));
  }

  public static async runAsync(attemptAsync: () => Promise<NpmAttempt>, report: (text: string) => void,
    waitAsync: (milliseconds: number) => Promise<unknown> = delay, now: () => number = Date.now): Promise<number | null> {
    const start = now();
    let last = await attemptAsync();
    for (const pause of NpmRetry.PAUSES) {
      if (last.code === 0 || !NpmRetry.isDropped(last.log))
        return last.code;
      if (now() - start + pause > NpmRetry.LIMIT) {
        report(`npm stopped on a dropped connection again, and another try would run past the ${NpmRetry.LIMIT / 60000}-minute limit, so it fails.\n`);
        return last.code;
      }
      const requests = last.log.split(/\r?\n/).filter(t => NpmRetry.REQUEST.test(t)).slice(-NpmRetry.REQUEST_LINES);
      report(`npm stopped on a read that stalled or a connection that was reset or went idle, which npm doesn't retry, so it runs again in ${pause / 1000} seconds. Its last requests:\n${requests.join("\n")}\n`);
      await waitAsync(pause);
      last = await attemptAsync();
    }
    return last.code;
  }
}
