/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MacScriptProgress } from "./mac-script-progress.ts";

export class MacStartupProgress extends MacScriptProgress {
  public readonly durations: readonly number[];
  public readonly running: boolean | null;

  public constructor(startedMs: number | null, durations: readonly number[], running: boolean | null) {
    super(startedMs, null, null);
    this.durations = durations;
    this.running = running;
  }
}
