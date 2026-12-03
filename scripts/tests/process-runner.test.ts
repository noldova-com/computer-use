/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import { ProcessTimeoutException } from "../exceptions/process-timeout.exception.ts";
import { ProcessRunner } from "../services/process-runner.ts";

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
});
