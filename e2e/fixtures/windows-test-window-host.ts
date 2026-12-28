/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WindowsTestWindow } from "../../src/noldova.computer-use.runtime/tests/native/windows-test-window.fixture.ts";

import { Cleanup } from "./cleanup.ts";
import type { ITestWindow } from "./i-test-window.ts";

export class WindowsTestWindowHost implements ITestWindow {
  private static readonly PROGRAM: string = "\\powershell.exe";

  private readonly window: Pick<WindowsTestWindow, "closeAsync" | "takeLineAsync">;
  private readonly limitMs: number;

  public constructor(window: Pick<WindowsTestWindow, "closeAsync" | "takeLineAsync">, limitMs: number) {
    this.window = window;
    this.limitMs = limitMs;
  }

  public static async openAsync(limitMs: number): Promise<WindowsTestWindowHost> {
    const { WindowsTestWindow: Window } = await import("../../src/noldova.computer-use.runtime/tests/native/windows-test-window.fixture.ts");
    const host = new WindowsTestWindowHost(new Window(), limitMs);
    await host.waitUntilReadyAsync();
    return host;
  }

  public async waitUntilReadyAsync(): Promise<void> {
    try {
      await this.window.takeLineAsync("ready ", this.limitMs);
    }
    catch (error) {
      await Cleanup.runAsync(() => Promise.reject(error), () => this.closeAsync());
    }
  }

  public isTestWindowApp(identity: string): boolean {
    return identity.toLowerCase().endsWith(WindowsTestWindowHost.PROGRAM);
  }

  public async bringToFrontAsync(): Promise<void> {
  }

  public async waitForSaveAsync(): Promise<void> {
    await this.window.takeLineAsync("pressed save", this.limitMs);
  }

  public async closeAsync(): Promise<void> {
    const code = await this.window.closeAsync(this.limitMs);
    if (code === null)
      throw new Error(`The test window didn't close by itself within ${this.limitMs} ms.`);
    if (code !== 0)
      throw new Error(`The test window's process failed with exit code ${code}.`);
  }
}
