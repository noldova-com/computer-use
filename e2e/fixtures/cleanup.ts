/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class Cleanup {
  // Runs the work, then every step whether or not something before it failed, and throws each error that came, so no later one hides the first.
  public static async runAsync(work: () => Promise<void>, ...steps: readonly (() => Promise<void>)[]): Promise<void> {
    const errors: unknown[] = [];
    for (const run of [work, ...steps]) {
      try {
        await run();
      }
      catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1)
      throw errors[0];
    if (errors.length > 1)
      throw new AggregateError(errors, errors.map(t => t instanceof Error ? t.message : String(t)).join("\nIts cleanup failed as well: "));
  }
}
