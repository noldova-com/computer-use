/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ComputerUseException } from "@noldova/computer-use.runtime";
import { MacDesktopException, MacScriptEndedException, MacScriptProgress, MacScriptTimedOutException } from "@noldova/computer-use.runtime/macos";
import { Exception } from "@noldova/context.exceptions";

describe("MacScriptTimedOutException", () => {
  it("carries its message, its facts and its name", () => {
    const progress = new MacScriptProgress(9900, 4000, 3000);
    const exception = new MacScriptTimedOutException("listWindows", 10000, progress);

    assert.equal(exception.message, "The macOS input process didn't answer listWindows within 10000 ms, so it was ended. "
      + "It had started 9900 ms earlier, was ready 4000 ms earlier and had begun listWindows 3000 ms earlier.");
    assert.equal(exception.method, "listWindows");
    assert.equal(exception.progress, progress);
    assert.equal(exception.timeoutMs, 10000);
    assert.equal(exception.name, "MacScriptTimedOutException");
  });

  it("says the last step the process reached when it hadn't begun the call", () => {
    assert.deepEqual([new MacScriptProgress(null, null, null), new MacScriptProgress(9900, null, null), new MacScriptProgress(9900, 4000, null)]
      .map(t => new MacScriptTimedOutException("listApps", 10000, t).message.split("ended. ")[1]),
    ["It hadn't started.", "It had started 9900 ms earlier and wasn't ready.", "It had started 9900 ms earlier, was ready 4000 ms earlier and hadn't begun listApps."]);
  });

  it("is its category, MacScriptEndedException, MacDesktopException, a computer use exception and a context exception", () => {
    const exception = new MacScriptTimedOutException("listWindows", 10000, new MacScriptProgress(null, null, null));

    assert.ok(exception instanceof MacScriptEndedException);
    assert.ok(exception instanceof MacDesktopException);
    assert.ok(exception instanceof ComputerUseException);
    assert.ok(exception instanceof Exception);
  });
});
