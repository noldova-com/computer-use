/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NpmAttempt } from "../fixtures/npm-attempt.ts";
import { NpmRetry } from "../fixtures/npm-retry.ts";

class ScriptedNpm {
  public readonly waits: number[] = [];
  public readonly reports: string[] = [];
  public attempts: number = 0;
  private readonly answers: readonly NpmAttempt[];
  private clock: number = 0;
  private readonly tick: number;

  public constructor(answers: readonly NpmAttempt[], tick: number = 0) {
    this.answers = answers;
    this.tick = tick;
  }

  public static log(...lines: readonly string[]): string {
    return lines.map((t, i) => `${i} ${t}`).join("\n");
  }

  public async runAsync(): Promise<number | null> {
    return await NpmRetry.runAsync(async () => this.answers[this.attempts++] ?? new NpmAttempt(0, ""), t => this.reports.push(t), async t => {
      this.waits.push(t);
      this.clock += t;
    }, () => this.clock += this.tick);
  }
}

describe("NpmRetry", () => {
  it("runs npm again after it went idle, naming its last requests, and ends with the run that passed", async () => {
    const npm = new ScriptedNpm([new NpmAttempt(1, ScriptedNpm.log("http fetch GET 200 https://registry.npmjs.org/a 12ms", "error code EIDLETIMEOUT",
      "error Idle timeout reached for host registry.npmjs.org:443")), new NpmAttempt(0, "")]);

    assert.equal(await npm.runAsync(), 0);
    assert.deepEqual(npm.waits, [5000]);
    assert.equal(npm.attempts, 2);
    assert.match(npm.reports.join(""), /runs again in 5 seconds\. Its last requests:\n0 http fetch GET 200 https:\/\/registry\.npmjs\.org\/a 12ms\n$/);
  });

  it("runs npm again after a read that timed out or a connection that was reset while reading", async () => {
    const dropped = [ScriptedNpm.log("error code ETIMEDOUT", "error syscall read"), ScriptedNpm.log("error code ECONNRESET", "error network aborted")];
    const runs = dropped.map(t => new ScriptedNpm([new NpmAttempt(1, t), new NpmAttempt(0, "")]));

    assert.deepEqual(await Promise.all(runs.map(t => t.runAsync())), [0, 0]);
    assert.deepEqual(runs.map(t => t.attempts), [2, 2]);
  });

  it("runs npm again when its log ends each line with CRLF, as npm writes it on Windows", async () => {
    const dropped = [ScriptedNpm.log("error code EIDLETIMEOUT"), ScriptedNpm.log("error code ETIMEDOUT", "error syscall read"),
      ScriptedNpm.log("error code ECONNRESET", "error network aborted")].map(t => `${t.replaceAll("\n", "\r\n")}\r\n`);
    const runs = dropped.map(t => new ScriptedNpm([new NpmAttempt(1, t), new NpmAttempt(0, "")]));

    assert.deepEqual(await Promise.all(runs.map(t => t.runAsync())), [0, 0, 0]);
    assert.deepEqual(runs.map(t => t.attempts), [2, 2, 2]);
  });

  it("fails at once on any other error, a timeout that wasn't a read among them", async () => {
    const other = [ScriptedNpm.log("error code E404"), ScriptedNpm.log("error code ETIMEDOUT", "error syscall connect"), ""];
    const runs = other.map(t => new ScriptedNpm([new NpmAttempt(1, t)]));

    assert.deepEqual(await Promise.all(runs.map(t => t.runAsync())), [1, 1, 1]);
    assert.deepEqual(runs.map(t => [t.attempts, t.waits.length]), [[1, 0], [1, 0], [1, 0]]);
  });

  it("fails with the last run once its three pauses are spent", async () => {
    const idle = new NpmAttempt(1, ScriptedNpm.log("error code EIDLETIMEOUT"));
    const npm = new ScriptedNpm([idle, idle, idle, new NpmAttempt(7, ScriptedNpm.log("error code EIDLETIMEOUT"))]);

    assert.equal(await npm.runAsync(), 7);
    assert.deepEqual(npm.waits, [5000, 30000, 60000]);
    assert.equal(npm.attempts, 4);
  });

  it("fails rather than pause past its ten-minute limit", async () => {
    const idle = new NpmAttempt(1, ScriptedNpm.log("error code EIDLETIMEOUT"));
    const npm = new ScriptedNpm([idle, idle, idle, idle], 300000);

    assert.equal(await npm.runAsync(), 1);
    assert.deepEqual(npm.waits, [5000]);
    assert.match(npm.reports.at(-1) ?? "", /past the 10-minute limit/);
  });
});
