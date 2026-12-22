/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { mock } from "node:test";
import { fileURLToPath } from "node:url";

import { type MacScriptEndedException, MacScriptProcess } from "@noldova/computer-use.runtime/macos";
import type { OwnedProcess, ProcessRequest } from "@noldova/desktop.runtime";

import { ProgramStarterDouble } from "../doubles/program-starter-double.fixture.ts";

export class MacScriptFixture extends ProgramStarterDouble {
  public static readonly script: string = fileURLToPath(new URL("../fixtures/mac-script-double.cjs", import.meta.url));
  public static readonly timeoutMs: number = 10_000;

  public readonly starts: Promise<OwnedProcess>[] = [];
  public holdSpawn: boolean = false;
  public heldOutput: PassThrough | null = null;

  public override startProcessAsync(request: ProcessRequest): Promise<OwnedProcess> {
    if (this.holdSpawn) {
      this.requests.push(request);
      return new Promise<never>(() => undefined);
    }
    const start = super.startProcessAsync(request);
    const output = this.heldOutput;
    if (output !== null)
      void start.then(program => mock.getter(program, "output", () => output));
    this.starts.push(start);
    return start;
  }

  public static async withProcessAsync(test: (process: MacScriptProcess, starter: ProgramStarterDouble) => Promise<void>): Promise<void> {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [MacScriptFixture.script], MacScriptFixture.timeoutMs);
    try {
      await test(channel, starter);
    } finally {
      await channel.closeAsync();
    }
  }

  public static async assertEndedAsync(call: Promise<unknown>, type: abstract new (...args: never[]) => MacScriptEndedException, message: string | RegExp): Promise<void> {
    await assert.rejects(call, type);
    await assert.rejects(call, { message });
  }
}
