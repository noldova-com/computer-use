/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile, type ChildProcess } from "node:child_process";
import path from "node:path";

import { Resources } from "../resources.ts";

export class ProcessTree {
  public get isGrouped(): boolean {
    return process.platform !== Resources.windowsPlatform;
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

  private static get taskkillPath(): string {
    return path.join(process.env[Resources.systemRootVariable] ?? Resources.defaultSystemRoot, ...Resources.taskkillSegments);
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
