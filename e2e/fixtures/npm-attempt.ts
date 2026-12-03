/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NpmAttempt {
  public readonly code: number | null;
  public readonly log: string;

  public constructor(code: number | null, log: string) {
    this.code = code;
    this.log = log;
  }
}
