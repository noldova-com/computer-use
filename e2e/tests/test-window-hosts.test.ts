/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ITestWindow } from "../fixtures/i-test-window.ts";
import { Cleanup } from "../fixtures/cleanup.ts";
import { MacTestWindowHost } from "../fixtures/mac-test-window-host.ts";
import { WindowsTestWindowHost } from "../fixtures/windows-test-window-host.ts";

const LIMIT_MS: number = 10_000;
const LINE_ERROR: string = "The window stopped answering.";
const FORCED_CLOSE: RegExp = /^The test window didn't close (by itself )?within 10000 ms/;

interface IReadyHost extends ITestWindow {
  waitUntilReadyAsync(): Promise<void>;
}

class StandInWindow {
  public readonly bundleId: string = "stand-in";
  public readonly limits: number[] = [];
  private readonly answers: boolean;

  public constructor(answers: boolean) {
    this.answers = answers;
  }

  public async bringToFrontAsync(timeoutMs: number): Promise<void> {
    await this.takeLineAsync("front", timeoutMs);
  }

  public takeLineAsync(prefix: string, timeoutMs: number): Promise<string> {
    this.limits.push(timeoutMs);
    return this.answers ? Promise.resolve(prefix) : Promise.reject(new Error(LINE_ERROR));
  }
}

class StandInMacWindow extends StandInWindow {
  private readonly closes: boolean;

  public constructor(answers: boolean, closes: boolean) {
    super(answers);
    this.closes = closes;
  }

  public closeAsync(timeoutMs: number): Promise<boolean> {
    this.limits.push(timeoutMs);
    return Promise.resolve(this.closes);
  }
}

class StandInWindowsWindow extends StandInWindow {
  private readonly closes: boolean;

  public constructor(answers: boolean, closes: boolean) {
    super(answers);
    this.closes = closes;
  }

  public closeAsync(timeoutMs: number): Promise<number | null> {
    this.limits.push(timeoutMs);
    return Promise.resolve(this.closes ? 0 : null);
  }
}

const hosts: readonly { readonly name: string; readonly open: (answers: boolean, closes: boolean) => { readonly host: IReadyHost; readonly limits: readonly number[] } }[] = [
  { name: "macOS", open: (answers, closes) => {
    const window = new StandInMacWindow(answers, closes);
    return { host: new MacTestWindowHost(window, LIMIT_MS), limits: window.limits };
  } },
  { name: "Windows", open: (answers, closes) => {
    const window = new StandInWindowsWindow(answers, closes);
    return { host: new WindowsTestWindowHost(window, LIMIT_MS), limits: window.limits };
  } }
];

const failureOfAsync = async (run: () => Promise<void>): Promise<unknown> => await run().then(() => null, (error: unknown) => error);
const messagesOf = (error: unknown): readonly string[] => error === null ? [] : error instanceof AggregateError ? error.errors.map(t => messagesOf(t)).flat()
  : [error instanceof Error ? error.message : String(error)];

for (const { name, open } of hosts)
  describe(`The ${name} test window's host`, () => {
    for (const answers of [true, false])
      for (const closes of [true, false])
        for (const [wait, waitAsync] of [
          ["ready line", async (host: IReadyHost) => await host.waitUntilReadyAsync()],
          ["Save line", async (host: IReadyHost) => await Cleanup.runAsync(() => host.waitForSaveAsync(), () => host.closeAsync())]
        ] as const)
          it(`fails for each part that hangs: the ${wait} ${answers ? "comes" : "doesn't come"}, the window ${closes ? "closes" : "doesn't close"}`, async () => {
            const { host, limits } = open(answers, closes);

            const messages = messagesOf(await failureOfAsync(async () => await waitAsync(host)));

            const isClosed = wait === "Save line" || !answers;
            assert.deepEqual(messages.map(t => FORCED_CLOSE.test(t) ? "forced close" : t), [...answers ? [] : [LINE_ERROR], ...isClosed && !closes ? ["forced close"] : []]);
            assert.deepEqual(limits, isClosed ? [LIMIT_MS, LIMIT_MS] : [LIMIT_MS]);
          });
  });

describe("Cleanup", () => {
  it("runs every step after a failure, and names each error in its order", async () => {
    const ran: string[] = [];
    const step = (name: string, fails: boolean) => async (): Promise<void> => {
      ran.push(name);
      await Promise.resolve();
      if (fails)
        throw new Error(name);
    };

    const error = await failureOfAsync(async () => await Cleanup.runAsync(step("work", true), step("agent", true), step("window", false), step("pointer", true)));

    assert.deepEqual(ran, ["work", "agent", "window", "pointer"]);
    assert.deepEqual(messagesOf(error), ["work", "agent", "pointer"]);
    assert.ok(error instanceof Error);
    assert.equal(error.message, "work\nIts cleanup failed as well: agent\nIts cleanup failed as well: pointer");
  });

  it("throws a lone error as it is, and nothing when nothing failed", async () => {
    const alone = new Error("alone");

    assert.equal(await failureOfAsync(async () => await Cleanup.runAsync(() => Promise.resolve(), () => Promise.reject(alone))), alone);
    assert.equal(await failureOfAsync(async () => await Cleanup.runAsync(() => Promise.resolve(), () => Promise.resolve())), null);
  });
});
