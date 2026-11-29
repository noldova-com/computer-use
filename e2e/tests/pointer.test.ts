/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Pointer } from "../fixtures/pointer.ts";

const HELPER_ENDS_WITHIN_MS: number = 5_000;
const HAS_HELPER: boolean = process.platform === "darwin" || process.platform === "win32";

describe("Pointer", () => {
  it("ends its helper and names its limit when the helper doesn't answer within it", { skip: !HAS_HELPER && "The pointer's helpers run on macOS and Windows only." }, async () => {
    const start = performance.now();

    await assert.rejects(Pointer.readAsync(1), { message: "The pointer's helper didn't answer within 1 ms, so it was ended." });

    assert.ok(performance.now() - start < HELPER_ENDS_WITHIN_MS, `The helper's end took ${Math.round(performance.now() - start)} ms.`);
  });
});
