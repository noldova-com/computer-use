/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Cleanup } from "./cleanup.ts";
import type { ITestWindow } from "./i-test-window.ts";
import { MacTestWindowHost } from "./mac-test-window-host.ts";
import type { Pointer } from "./pointer.ts";
import { WindowsTestWindowHost } from "./windows-test-window-host.ts";

export class TestWindows {
  public static async openAsync(limitMs: number): Promise<ITestWindow> {
    if (process.platform === "win32")
      return await WindowsTestWindowHost.openAsync(limitMs);
    if (process.platform === "darwin")
      return await MacTestWindowHost.openAsync(limitMs);
    throw new Error(`The native test windows open on Windows and macOS, not on ${process.platform}.`);
  }

  // The window moves the pointer before it reports itself ready, so the pointer goes back even when the open fails.
  public static async useAsync(pointer: Pick<Pointer, "restoreAsync">, openAsync: () => Promise<ITestWindow>, workAsync: (window: ITestWindow) => Promise<void>): Promise<void> {
    await Cleanup.runAsync(async () => {
      const window = await openAsync();
      await Cleanup.runAsync(() => workAsync(window), () => window.closeAsync());
    }, () => pointer.restoreAsync());
  }
}
