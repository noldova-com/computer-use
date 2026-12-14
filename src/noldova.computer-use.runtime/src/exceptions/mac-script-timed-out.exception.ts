/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MacScriptProgress } from "../models/mac-script-progress.ts";
import { Resources } from "../resources.ts";
import { MacScriptEndedException } from "./mac-script-ended.exception.ts";

export class MacScriptTimedOutException extends MacScriptEndedException {
  public readonly method: string;
  public readonly progress: MacScriptProgress;
  public readonly timeoutMs: number;

  public constructor(method: string, timeoutMs: number, progress: MacScriptProgress) {
    super(Resources.formatMacScriptTimedOut(method, timeoutMs, progress));

    this.method = method;
    this.progress = progress;
    this.timeoutMs = timeoutMs;
  }
}
