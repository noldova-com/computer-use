/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import path from "node:path";

import { ProcessNotStartedException } from "../exceptions/process-not-started.exception.ts";
import { ProcessOutputTooLongException } from "../exceptions/process-output-too-long.exception.ts";
import { ProcessTimeoutException } from "../exceptions/process-timeout.exception.ts";
import type { ProcessException } from "../exceptions/process.exception.ts";
import { ProcessResult } from "../models/process-result.ts";
import { Resources } from "../resources.ts";
import { ProcessTree } from "./process-tree.ts";

export class ProcessRunner {
  private readonly report: (line: string) => void;
  private readonly tree: ProcessTree = new ProcessTree();

  public constructor(report: (line: string) => void) {
    this.report = report;
  }

  public captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv): Promise<ProcessResult> {
    this.report(Resources.formatRunning(path.basename(command), commandArguments, directory));
    return new Promise<ProcessResult>((resolve, reject) => {
      const child = spawn(command, [...commandArguments], {
        cwd: directory,
        shell: false,
        stdio: [Resources.ignoredStdio, Resources.pipedStdio, Resources.pipedStdio],
        windowsHide: true,
        env: environment ?? process.env,
        detached: this.tree.isGrouped
      });
      this.tree.hold(child);
      const output: Buffer[] = [];
      const errorOutput: Buffer[] = [];
      let size = 0;
      let failure: ProcessException | null = null;
      const stop = (t: ProcessException): void => {
        failure ??= t;
        this.tree.end(child);
        child.stdout.destroy();
        child.stderr.destroy();
      };
      const receive = (chunks: Buffer[], chunk: Buffer): void => {
        size += chunk.length;
        if (size > Resources.maxProcessOutputBytes)
          stop(new ProcessOutputTooLongException(command, Resources.maxProcessOutputBytes));
        else
          chunks.push(chunk);
      };
      const timer = setTimeout(() => stop(new ProcessTimeoutException(command, timeout)), timeout);
      child.stdout.on("data", (t: Buffer) => receive(output, t));
      child.stderr.on("data", (t: Buffer) => receive(errorOutput, t));
      child.on("error", t => stop(new ProcessNotStartedException(command, t)));
      child.once("exit", () => this.tree.endRest(child));
      child.on("close", t => {
        clearTimeout(timer);
        if (failure === null)
          resolve(new ProcessResult(t, Buffer.concat(output).toString(Resources.textEncoding), Buffer.concat(errorOutput).toString(Resources.textEncoding)));
        else
          reject(failure);
      });
    });
  }

  public async runAsync(program: string, parameters: readonly string[], folder: string, timeout: number | null, environment?: NodeJS.ProcessEnv): Promise<number> {
    this.report(Resources.formatRunning(path.basename(program), parameters, folder));
    return await new Promise<number>((resolve, reject) => {
      const child = spawn(program, parameters, { cwd: folder, stdio: Resources.inheritedStdio, env: environment ?? process.env, detached: timeout !== null && this.tree.isGrouped });
      if (timeout !== null)
        this.tree.hold(child);
      let failure: ProcessException | null = null;
      const timer = timeout === null ? null : setTimeout(() => {
        failure = new ProcessTimeoutException(program, timeout);
        this.tree.end(child);
      }, timeout);
      child.once("error", t => {
        if (timer !== null)
          clearTimeout(timer);
        reject(t);
      });
      child.once("exit", (code, signal) => {
        if (timer !== null)
          clearTimeout(timer);
        if (failure === null)
          resolve(code ?? (signal === null ? Resources.failureExitCode : Resources.signalExitBase));
        else
          reject(failure);
      });
    });
  }
}
