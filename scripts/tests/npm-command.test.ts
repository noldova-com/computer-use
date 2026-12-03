/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ProcessResult } from "../models/process-result.ts";
import { NpmCommand } from "../services/npm-command.ts";
import { ProcessRunner } from "../services/process-runner.ts";

class RecordedRun {
  public readonly command: string;
  public readonly commandArguments: readonly string[];
  public readonly directory: string;
  public readonly timeout: number;
  public readonly environment: NodeJS.ProcessEnv;
  public readonly reportsBefore: number;

  public constructor(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment: NodeJS.ProcessEnv, reportsBefore: number) {
    this.command = command;
    this.commandArguments = commandArguments;
    this.directory = directory;
    this.timeout = timeout;
    this.environment = environment;
    this.reportsBefore = reportsBefore;
  }
}

class RecordingRunner extends ProcessRunner {
  public readonly runs: RecordedRun[] = [];
  private readonly reports: readonly string[];

  public constructor(reports: readonly string[]) {
    super();
    this.reports = reports;
  }

  public override captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv): Promise<ProcessResult> {
    this.runs.push(new RecordedRun(command, commandArguments, directory, timeout, environment ?? {}, this.reports.length));
    return Promise.resolve(new ProcessResult(0, "", ""));
  }
}

describe("NpmCommand", () => {
  it("names each npm command before it runs it, and limits each of npm's fetches to 60 s with three retries, keeping the rest of the environment", async () => {
    const reports: string[] = [];
    const runner = new RecordingRunner(reports);
    const npm = new NpmCommand(runner, { npm_execpath: "npm-cli.js", npm_config_fetch_timeout: "300000", KEPT: "yes" }, t => reports.push(t));

    await npm.runAsync(["install", "--no-save", "a.tgz"], "work");

    assert.deepEqual(reports, ["Running npm install --no-save a.tgz in work"]);
    const run = runner.runs.at(0);
    assert.equal(runner.runs.length, 1);
    assert.equal(run?.reportsBefore, 1);
    assert.equal(run?.command, process.execPath);
    assert.deepEqual(run?.commandArguments, ["npm-cli.js", "install", "--no-save", "a.tgz"]);
    assert.equal(run?.directory, "work");
    assert.equal(run?.timeout, 600_000);
    assert.equal(run?.environment["npm_config_fetch_timeout"], "60000");
    assert.equal(run?.environment["npm_config_fetch_retries"], "3");
    assert.equal(run?.environment["KEPT"], "yes");
  });
});
