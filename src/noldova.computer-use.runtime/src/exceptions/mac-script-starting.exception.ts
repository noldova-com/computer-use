/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MacStartupProgress } from "../models/mac-startup-progress.ts";
import { Resources } from "../resources.ts";
import { MacDesktopException } from "./mac-desktop.exception.ts";

export class MacScriptStartingException extends MacDesktopException {
  public readonly method: string;
  public readonly progress: MacStartupProgress;

  public constructor(method: string, progress: MacStartupProgress) {
    super(Resources.formatMacScriptStarting(method, progress));

    this.method = method;
    this.progress = progress;
  }
}
