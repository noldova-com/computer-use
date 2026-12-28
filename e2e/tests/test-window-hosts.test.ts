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
import { TestWindows } from "../fixtures/test-windows.ts";
import { WindowsTestWindowHost } from "../fixtures/windows-test-window-host.ts";

const LIMIT_MS: number = 10_000;
const LINE_ERROR: string = "The window stopped answering.";
const FAILED_EXIT_CODE: number = 3;

type Ending = "closes" | "doesn't close" | "crashes";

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
  public readonly hasReportedClose: boolean;
  private readonly ending: Ending;

  public constructor(answers: boolean, ending: Ending) {
    super(answers);
    this.ending = ending;
    this.hasReportedClose = ending === "closes";
  }

  public closeAsync(timeoutMs: number): Promise<boolean> {
    this.limits.push(timeoutMs);
    return Promise.resolve(this.ending !== "doesn't close");
  }
}

class StandInWindowsWindow extends StandInWindow {
  private static readonly EXIT_CODES: Readonly<Record<Ending, number | null>> = { "closes": 0, "doesn't close": null, "crashes": FAILED_EXIT_CODE };

  private readonly ending: Ending;

  public constructor(answers: boolean, ending: Ending) {
    super(answers);
    this.ending = ending;
  }

  public closeAsync(timeoutMs: number): Promise<number | null> {
    this.limits.push(timeoutMs);
    return Promise.resolve(StandInWindowsWindow.EXIT_CODES[this.ending]);
  }
}

interface IHostCase {
  readonly name: string;
  readonly errors: Readonly<Record<Ending, readonly string[]>>;
  readonly open: (answers: boolean, ending: Ending) => { readonly host: IReadyHost; readonly limits: readonly number[] };
}

const hosts: readonly IHostCase[] = [
  {
    name: "macOS",
    errors: {
      "closes": [],
      "doesn't close": ["The test window didn't close within 10000 ms, so its process was ended."],
      "crashes": ["The test window's process ended without reporting its close."]
    },
    open: (answers, ending) => {
      const window = new StandInMacWindow(answers, ending);
      return { host: new MacTestWindowHost(window, LIMIT_MS), limits: window.limits };
    }
  },
  {
    name: "Windows",
    errors: {
      "closes": [],
      "doesn't close": ["The test window didn't close by itself within 10000 ms."],
      "crashes": ["The test window's process failed with exit code 3."]
    },
    open: (answers, ending) => {
      const window = new StandInWindowsWindow(answers, ending);
      return { host: new WindowsTestWindowHost(window, LIMIT_MS), limits: window.limits };
    }
  }
];

const failureOfAsync = async (run: () => Promise<void>): Promise<unknown> => await run().then(() => null, (error: unknown) => error);
const messagesOf = (error: unknown): readonly string[] => error === null ? [] : error instanceof AggregateError ? error.errors.map(t => messagesOf(t)).flat()
  : [error instanceof Error ? error.message : String(error)];

for (const { name, errors, open } of hosts)
  describe(`The ${name} test window's host`, () => {
    for (const answers of [true, false])
      for (const ending of ["closes", "doesn't close", "crashes"] as const)
        for (const [wait, waitAsync] of [
          ["ready line", async (host: IReadyHost) => await host.waitUntilReadyAsync()],
          ["Save line", async (host: IReadyHost) => await Cleanup.runAsync(() => host.waitForSaveAsync(), () => host.closeAsync())]
        ] as const)
          it(`names each part that failed: the ${wait} ${answers ? "comes" : "doesn't come"}, the window ${ending}`, async () => {
            const { host, limits } = open(answers, ending);

            const messages = messagesOf(await failureOfAsync(async () => await waitAsync(host)));

            const isClosed = wait === "Save line" || !answers;
            assert.deepEqual(messages, [...answers ? [] : [LINE_ERROR], ...isClosed ? errors[ending] : []]);
            assert.deepEqual(limits, isClosed ? [LIMIT_MS, LIMIT_MS] : [LIMIT_MS]);
          });
  });

describe("The test window's use", () => {
  for (const opens of [true, false])
    for (const works of [true, false])
      for (const closes of [true, false])
        for (const restores of [true, false])
          it(`puts the pointer back and keeps every error: the open ${opens ? "works" : "fails"}, the work ${works ? "works" : "fails"}, the close ${closes ? "works" : "fails"}, the pointer's restore ${restores ? "works" : "fails"}`, async () => {
            const ran: string[] = [];
            const runAsync = async (name: string, succeeds: boolean): Promise<void> => {
              ran.push(name);
              await Promise.resolve();
              if (!succeeds)
                throw new Error(name);
            };
            const window: ITestWindow = {
              isTestWindowApp: () => true,
              bringToFrontAsync: () => Promise.resolve(),
              waitForSaveAsync: () => Promise.resolve(),
              closeAsync: () => runAsync("close", closes)
            };

            const error = await failureOfAsync(async () => await TestWindows.useAsync({ restoreAsync: () => runAsync("restore", restores) }, async () => {
              await runAsync("open", opens);
              return window;
            }, () => runAsync("work", works)));

            assert.deepEqual(ran, opens ? ["open", "work", "close", "restore"] : ["open", "restore"]);
            const failed = [...opens ? [] : ["open"], ...works ? [] : ["work"], ...closes ? [] : ["close"], ...restores ? [] : ["restore"]];
            assert.deepEqual(messagesOf(error), failed.filter(t => ran.includes(t)));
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
