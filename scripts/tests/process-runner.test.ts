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
import { pathToFileURL } from "node:url";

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

  public static script(file: string, grandchildOutput: string): string {
    return `const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { stdio: ${JSON.stringify(grandchildOutput)} }); c.unref(); require("node:fs").writeFileSync(${JSON.stringify(file)}, process.pid + " " + c.pid);`;
  }

  public static async processIdsAsync(file: string): Promise<readonly number[]> {
    for (let polls = 0; polls < 100; polls++) {
      const text = await readFile(file, "utf8").catch(() => "");
      if (/^\d+ \d+$/.test(text))
        return text.split(" ").map(Number);
      await delay(100);
    }
    throw new Error(`No process IDs in ${file}`);
  }

  public static async assertStopEndsTreeAsync(signal: NodeJS.Signals, code: number): Promise<void> {
    const folder = await mkdtemp(path.join(os.tmpdir(), "process-tree-"));
    const file = path.join(folder, "ids.txt");
    const runner = pathToFileURL(path.join(import.meta.dirname, "..", "services", "process-runner.ts")).href;
    const command = `${GrandchildProbe.script(file, "ignore")} setInterval(() => undefined, 1000);`;
    const build = spawn(process.execPath, ["--input-type=module", "-e",
      `import { ProcessRunner } from ${JSON.stringify(runner)}; await new ProcessRunner(() => undefined).runAsync(process.execPath, ["-e", ${JSON.stringify(command)}], ${JSON.stringify(folder)}, 60000);`], { stdio: "ignore" });
    const exit = new Promise<number | null>(resolve => build.once("exit", resolve));
    let ids: readonly number[] = [];
    try {
      ids = await GrandchildProbe.processIdsAsync(file);
      build.kill(signal);

      assert.equal(await exit, code);
      assert.deepEqual(await Promise.all(ids.map(t => GrandchildProbe.isGoneAsync(t))), [true, true]);
    }
    finally {
      build.kill();
      for (const id of ids.filter(t => GrandchildProbe.isRunning(t)))
        process.kill(id);
      await rm(folder, { recursive: true, force: true });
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

  it("ends the whole tree of a command, so a process the command started ends with it", async () => {
    const tree = new ProcessTree();
    const folder = await mkdtemp(path.join(os.tmpdir(), "process-tree-"));
    const file = path.join(folder, "ids.txt");
    const child = spawn(process.execPath, ["-e", `${GrandchildProbe.script(file, "ignore")} setInterval(() => undefined, 1000);`], { stdio: "ignore", detached: tree.isGrouped });
    const exit = new Promise<void>(resolve => child.once("exit", () => resolve()));
    let grandchild = 0;
    try {
      grandchild = (await GrandchildProbe.processIdsAsync(file))[1] ?? 0;
      tree.end(child);
      await exit;

      assert.equal(await GrandchildProbe.isGoneAsync(grandchild), true);
    }
    finally {
      child.kill();
      if (grandchild > 0 && GrandchildProbe.isRunning(grandchild))
        process.kill(grandchild);
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("ends every held command's tree and exits with the signal's code when the build is interrupted with Ctrl+C", { skip: process.platform === "win32" && "Windows sends Ctrl+C to every process in the console, so no command is held" }, async () => {
    await GrandchildProbe.assertStopEndsTreeAsync("SIGINT", 130);
  });

  it("ends every held command's tree and exits with the signal's code when the build's terminal closes", { skip: process.platform === "win32" && "Windows ends every process in a closed console, so no command is held" }, async () => {
    await GrandchildProbe.assertStopEndsTreeAsync("SIGHUP", 129);
  });

  it("reads a kept command's output to its end when it exits leaving a process it started, which ends with it on Linux and macOS", async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), "process-tree-"));
    const file = path.join(folder, "ids.txt");
    const runner = new ProcessRunner(() => undefined);
    let ids: readonly number[] = [];
    try {
      const result = runner.captureAsync(process.execPath, ["-e", `${GrandchildProbe.script(file, "inherit")} process.stdout.write("kept");`], folder, 60_000)
        .then(t => t.text, (t: unknown) => t instanceof ProcessTimeoutException ? "timed out" : String(t));
      ids = await GrandchildProbe.processIdsAsync(file);

      assert.equal(await result, "kept");
      assert.equal(process.platform === "win32" || await GrandchildProbe.isGoneAsync(ids[1] ?? 0), true);
    }
    finally {
      for (const id of ids.filter(t => GrandchildProbe.isRunning(t)))
        process.kill(id);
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
