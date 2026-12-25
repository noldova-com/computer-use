/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NativeAnswers {
  public static async untilEndedAsync<T>(call: Promise<T>, signal: AbortSignal): Promise<T> {
    const ended = Promise.withResolvers<never>();
    const end = (): void => ended.reject(signal.reason);
    signal.addEventListener("abort", end, { once: true });
    try {
      return await Promise.race([call, ended.promise]);
    } finally {
      signal.removeEventListener("abort", end);
    }
  }
}
