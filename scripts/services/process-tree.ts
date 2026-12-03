/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile, type ChildProcess } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { Resources } from "../resources.ts";

export class ProcessTree {
  private static readonly held: Set<ChildProcess> = new Set<ChildProcess>();

  public get isGrouped(): boolean {
    return process.platform !== Resources.windowsPlatform;
  }

  public hold(child: ChildProcess): void {
    if (child.pid === undefined || !this.isGrouped)
      return;
    if (ProcessTree.held.size === 0)
      for (const signal of Resources.stopSignals)
        process.on(signal, ProcessTree.stopAll);
    ProcessTree.held.add(child);
    child.once("exit", () => ProcessTree.release(child));
  }

  public end(child: ChildProcess): void {
    const processId = child.pid;
    if (processId === undefined)
      return;
    if (this.isGrouped)
      ProcessTree.endGroup(child, processId);
    else
      execFile(ProcessTree.taskkillPath, [...Resources.taskkillTreeArguments, String(processId)], { windowsHide: true, timeout: Resources.taskkillTimeout }, () => child.kill());
  }

  public endRest(child: ChildProcess): void {
    if (this.isGrouped && child.pid !== undefined)
      ProcessTree.endGroup(child, child.pid);
  }

  private static get taskkillPath(): string {
    return path.join(process.env[Resources.systemRootVariable] ?? Resources.defaultSystemRoot, ...Resources.taskkillSegments);
  }

  private static release(child: ChildProcess): void {
    ProcessTree.held.delete(child);
    if (ProcessTree.held.size === 0)
      for (const signal of Resources.stopSignals)
        process.off(signal, ProcessTree.stopAll);
  }

  private static stopAll(this: void, signal: NodeJS.Signals): void {
    for (const child of ProcessTree.held)
      if (child.pid !== undefined)
        ProcessTree.endGroup(child, child.pid);
    process.exit(Resources.signalExitBase + os.constants.signals[signal]);
  }

  private static endGroup(child: ChildProcess, groupId: number): void {
    try {
      process.kill(-groupId, Resources.killSignal);
    }
    catch {
      child.kill();
    }
  }
}
