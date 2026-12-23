/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class MacPendingCall {
  public readonly id: number;
  public readonly line: string;
  public readonly method: string;
  public readonly reject: (error: Error) => void;
  public readonly requestedAt: number;
  public readonly requestedStep: number;
  public readonly resolve: (value: unknown) => void;
  public leaving: Disposable | null = null;
  public timer: NodeJS.Timeout | undefined = undefined;

  public constructor(id: number, line: string, method: string, requestedAt: number, requestedStep: number, resolve: (value: unknown) => void, reject: (error: Error) => void) {
    this.id = id;
    this.line = line;
    this.method = method;
    this.requestedAt = requestedAt;
    this.requestedStep = requestedStep;
    this.resolve = resolve;
    this.reject = reject;
  }

  public endWait(): void {
    this.leaving?.[Symbol.dispose]();
    this.leaving = null;
  }

  public end(): void {
    this.endWait();
    clearTimeout(this.timer);
  }
}
