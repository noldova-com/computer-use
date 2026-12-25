/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class MacSignatureRule {
  public readonly authority: RegExp;
  public readonly isSystem: boolean;
  public readonly publisher: string | null;
  public readonly requirement: string;

  public constructor(authority: RegExp, requirement: string, publisher: string | null, isSystem: boolean) {
    this.authority = authority;
    this.isSystem = isSystem;
    this.publisher = publisher;
    this.requirement = requirement;
  }
}
