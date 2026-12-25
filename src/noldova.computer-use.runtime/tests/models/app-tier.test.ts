/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AppIdentity, AppInfo, ClickCount, PointerButton } from "@noldova/computer-use.runtime";
import { ToolFailureCode } from "@noldova/desktop.runtime";

import { ClickCalls } from "../services/click-calls.fixture.ts";
import { RuntimeHarness } from "../services/runtime-harness.fixture.ts";

describe("an app's tier", () => {
  it("refuses a right click, a middle click, a triple click and modifiers in a click-only app, and sends its left clicks", async () => {
    const harness = await ClickCalls.shotAsync();
    await harness.grantAppAsync(RuntimeHarness.terminal);
    harness.windows.foreground = RuntimeHarness.windowOf(RuntimeHarness.terminal);
    const asked = harness.center.records().length;

    for (const more of [{ button: "right" }, { button: "middle" }, { button: "middle", count: 2 }, { count: 3 }, { modifiers: "Shift" }] as const)
      await RuntimeHarness.assertFailsAsync(harness.callAsync("computer_click", ClickCalls.clicking(0, 0, more)), ToolFailureCode.Refused, /^Command Prompt is granted at the ClickOnly tier, which allows only left clicks, single or double, without modifiers\. Nothing was sent\.$/);
    assert.equal(harness.center.records().length, asked);
    assert.equal(harness.input.sent.length, 0);

    await harness.callAsync("computer_click", ClickCalls.clicking(0, 0, { button: "left" }));
    await harness.callAsync("computer_click", ClickCalls.clicking(0, 0, { count: 2 }));

    assert.deepEqual(harness.input.sent.map(t => [t.button, t.count]), [[PointerButton.Left, ClickCount.Single], [PointerButton.Left, ClickCount.Double]]);
  });

  for (const [id, name] of [["C:\\Program Files\\Git\\usr\\bin\\mintty.exe", "Git Bash"], ["C:\\Program Files\\Microsoft VS Code\\Code.exe", "Visual Studio Code"], ["com.apple.Terminal", "Terminal"], ["com.apple.dt.Xcode", "Xcode"]] as const)
    it(`takes only the left button in ${name}, a terminal or a code editor`, async () => {
      const app = new AppInfo(new AppIdentity(id), name, null, true, false);
      const harness = await ClickCalls.shotAsync();
      harness.apps.apps = [...harness.apps.apps, app];
      await harness.grantAppAsync(app);
      harness.windows.foreground = RuntimeHarness.windowOf(app);

      for (const button of ["right", "middle"])
        await RuntimeHarness.assertFailsAsync(harness.callAsync("computer_click", ClickCalls.clicking(0, 0, { button })), ToolFailureCode.Refused, new RegExp(`^${name} is granted at the ClickOnly tier, which allows only left clicks, single or double, without modifiers\\. Nothing was sent\\.$`));
      assert.equal(harness.input.sent.length, 0);

      await harness.callAsync("computer_click", ClickCalls.clicking(0, 0));

      assert.deepEqual(harness.input.sent.map(t => t.button), [PointerButton.Left]);
    });
});
