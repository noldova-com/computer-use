/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class MacScriptProgress {
  public readonly begunMs: number | null;
  public readonly readyMs: number | null;
  public readonly startedMs: number | null;

  public constructor(startedMs: number | null, readyMs: number | null, begunMs: number | null) {
    this.begunMs = begunMs;
    this.readyMs = readyMs;
    this.startedMs = startedMs;
  }
}
