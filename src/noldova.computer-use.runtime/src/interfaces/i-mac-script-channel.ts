/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IMacScriptChannel {
  warmUp(): void;
  callAsync(method: string, parameters: object, signal: AbortSignal): Promise<unknown>;
  closeAsync(): Promise<void>;
}
