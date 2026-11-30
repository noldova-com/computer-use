/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";

import { expect, test as base } from "@playwright/test";

import { TestApp } from "./test-app.ts";

export { expect } from "@playwright/test";

export const test = base.extend<{ isComputerUseOn: boolean; dataFiles: Readonly<Record<string, string>>; waitsForStart: boolean; launchedApp: TestApp; app: TestApp }>({
  isComputerUseOn: [false, { option: true }],
  dataFiles: [{}, { option: true }],
  waitsForStart: [true, { option: true }],
  launchedApp: async ({ dataFiles }, use, testInfo) => {
    const app = await base.step("Launch the app and wait for its first window", async () => await TestApp.launchAsync(testInfo, dataFiles));
    await use(app);
    try {
      await app.keepTraceAsync();
    }
    finally {
      await app.quitAsync();
      expect(existsSync(app.root), `The test app's folder ${app.root} is still there after it quit.`).toBe(false);
    }
  },
  app: async ({ launchedApp, isComputerUseOn, waitsForStart }, use) => {
    if (waitsForStart)
      await base.step("Wait for the app's start", async () => await launchedApp.waitForStartAsync());
    if (isComputerUseOn)
      await base.step("Turn computer use on", async () => await launchedApp.setSettingAsync("computer-use.enabled", true));
    await use(launchedApp);
  }
});
