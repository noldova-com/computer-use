/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { ProcessNotStartedException } from "../exceptions/process-not-started.exception.ts";
import { ProcessTimeoutException } from "../exceptions/process-timeout.exception.ts";
import { ProcessRunner } from "../services/process-runner.ts";
import { ProcessTree } from "../services/process-tree.ts";

class GrandchildProbe {
  public static isRunning(processId: number): boolean {
    try {
      process.kill(processId, 0);
      return true;
    }
    catch (error: unknown) {
      return error instanceof Error && "code" in error && error.code === "EPERM";
    }
  }

  public static async isGoneAsync(processId: number): Promise<boolean> {
    for (let polls = 0; polls < 100 && GrandchildProbe.isRunning(processId); polls++)
      await delay(100);
    return !GrandchildProbe.isRunning(processId);
  }
}

describe("ProcessRunner", () => {
  it("names each command it runs before it runs it, with its arguments and its folder, whether it shows or keeps the command's output", async () => {
    const reports: string[] = [];
    const runner = new ProcessRunner(t => reports.push(t));
    const folder = import.meta.dirname;
    const program = path.basename(process.execPath);

    const shown = await runner.runAsync(process.execPath, ["-e", "process.exitCode = 3"], folder, 60_000);
    const kept = await runner.captureAsync(process.execPath, ["-e", "process.stdout.write('kept')"], folder, 60_000);

    assert.equal(shown, 3);
    assert.equal(kept.text, "kept");
    assert.deepEqual(reports, [`Running ${program} -e process.exitCode = 3 in ${folder}`, `Running ${program} -e process.stdout.write('kept') in ${folder}`]);
  });

  it("stops a command that shows its output and outlives its limit, and fails with the limit", async () => {
    const runner = new ProcessRunner(() => undefined);

    await assert.rejects(runner.runAsync(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], import.meta.dirname, 200), (error: unknown) =>
      error instanceof ProcessTimeoutException && error.timeout === 200);
  });

  it("leaves a command that shows its output without a limit when it is given none", async () => {
    const runner = new ProcessRunner(() => undefined);

    assert.equal(await runner.runAsync(process.execPath, ["-e", ""], import.meta.dirname, null), 0);
  });

  it("stops the whole tree of a command that outlives its limit, so a process the command started ends with it", async () => {
    const runner = new ProcessRunner(() => undefined);
    const folder = await mkdtemp(path.join(os.tmpdir(), "process-tree-"));
    const file = path.join(folder, "grandchild.txt");
    const script = `const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { stdio: "ignore" }); require("node:fs").writeFileSync(${JSON.stringify(file)}, String(c.pid)); setInterval(() => undefined, 1000);`;
    let grandchild = 0;
    try {
      await assert.rejects(runner.runAsync(process.execPath, ["-e", script], folder, 5_000), ProcessTimeoutException);
      grandchild = Number(await readFile(file, "utf8"));

      assert.equal(await GrandchildProbe.isGoneAsync(grandchild), true);
    }
    finally {
      if (grandchild > 0 && GrandchildProbe.isRunning(grandchild))
        process.kill(grandchild);
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("fails naming a command that cannot start, with no process to stop", async () => {
    const runner = new ProcessRunner(() => undefined);

    await assert.rejects(runner.captureAsync(path.join(import.meta.dirname, "missing-command"), [], import.meta.dirname, 60_000), ProcessNotStartedException);
  });

  it("ends quietly a command whose tree is already gone", async () => {
    const child = spawn(process.execPath, ["-e", ""], { stdio: "ignore", detached: new ProcessTree().isGrouped });
    const code = await new Promise<number | null>(resolve => child.once("exit", resolve));

    new ProcessTree().end(child);

    assert.equal(code, 0);
  });
});
