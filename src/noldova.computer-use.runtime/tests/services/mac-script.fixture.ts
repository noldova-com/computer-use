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

  private static readonly OPEN: Set<MacScriptFixture> = new Set();
  public readonly starts: Promise<OwnedProcess>[] = [];
  public holdSpawn: boolean = false;
  public heldOutput: PassThrough | null = null;

  public override startProcessAsync(request: ProcessRequest): Promise<OwnedProcess> {
    MacScriptFixture.OPEN.add(this);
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

  public async startedAsync(): Promise<OwnedProcess> {
    const programs = await Promise.all(this.starts);
    const program = programs.at(-1);
    assert.ok(program !== undefined);

    return program;
  }

  public static async endAllAsync(): Promise<void> {
    const starters = [...MacScriptFixture.OPEN];
    MacScriptFixture.OPEN.clear();
    await Promise.all(starters.map(async t => await t.endAsync()));
  }

  public static openSignal(): AbortSignal {
    return new AbortController().signal;
  }

  public static methodOf(line: unknown): unknown {
    const request: unknown = JSON.parse(String(line));

    return typeof request === "object" && request !== null && "method" in request ? request.method : null;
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
