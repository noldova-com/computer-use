/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MacTestWindow } from "../../src/noldova.computer-use.runtime/tests/native/mac-test-window.fixture.ts";

import { Cleanup } from "./cleanup.ts";
import type { ITestWindow } from "./i-test-window.ts";

export class MacTestWindowHost implements ITestWindow {
  private readonly window: Pick<MacTestWindow, "bringToFrontAsync" | "bundleId" | "closeAsync" | "hasReportedClose" | "takeLineAsync">;
  private readonly limitMs: number;

  public constructor(window: Pick<MacTestWindow, "bringToFrontAsync" | "bundleId" | "closeAsync" | "hasReportedClose" | "takeLineAsync">, limitMs: number) {
    this.window = window;
    this.limitMs = limitMs;
  }

  public static async openAsync(limitMs: number): Promise<MacTestWindowHost> {
    const host = new MacTestWindowHost(await MacTestWindow.openAsync(), limitMs);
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
    return identity === this.window.bundleId;
  }

  public async bringToFrontAsync(): Promise<void> {
    await this.window.bringToFrontAsync(this.limitMs);
  }

  public async waitForSaveAsync(): Promise<void> {
    await this.window.takeLineAsync("pressed save", this.limitMs);
  }

  public async closeAsync(): Promise<void> {
    if (!(await this.window.closeAsync(this.limitMs)))
      throw new Error(`The test window didn't close within ${this.limitMs} ms, so its process was ended.`);
    if (!this.window.hasReportedClose)
      throw new Error("The test window's process ended without reporting its close.");
  }
}
