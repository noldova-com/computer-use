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
import { MacDesktopException, MacScriptEndedException, MacScriptStartingException, MacStartupProgress } from "@noldova/computer-use.runtime/macos";

describe("MacScriptStartingException", () => {
  it("carries its message, its facts and its name, and isn't an end of the process", () => {
    const progress = new MacStartupProgress(9000, "framework imports", [100, 200, 8800], false);
    const exception = new MacScriptStartingException("listApps", progress);

    assert.equal(exception.message, "The macOS input process was still starting when the wait of listApps ended, so it wasn't sent. Its step was framework imports. The process had exited. "
      + "Timings: process launch 100 ms, macOS startup before script entry 200 ms, framework imports 8800 ms.");
    assert.equal(exception.method, "listApps");
    assert.equal(exception.progress, progress);
    assert.equal(exception.name, "MacScriptStartingException");
    assert.ok(exception instanceof MacDesktopException && exception instanceof ComputerUseException);
    assert.ok(!(exception instanceof MacScriptEndedException));
  });
});
