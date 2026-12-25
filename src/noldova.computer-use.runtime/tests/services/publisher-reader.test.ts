/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import type { JsonObject } from "@noldova/computer-use.protocol";
import { AppDescription, type AppInfo } from "@noldova/computer-use.runtime";
import { PermissionOption, ToolAbortReason, ToolFailureCode } from "@noldova/desktop.runtime";

import { RuntimeHarness } from "./runtime-harness.fixture.ts";

const TIMEOUT_MS = 3000;

function request(app: AppInfo): JsonObject {
  return { apps: [app.identity.id], reason: "To write the note." };
}

async function publishersAskedAsync(harness: RuntimeHarness, app: AppInfo): Promise<readonly string[]> {
  const call = harness.callAsync("computer_request_apps", request(app));
  await harness.answerAsync(RuntimeHarness.controlScreen, PermissionOption.AllowOnce);
  const pending = await harness.answerAsync(RuntimeHarness.controlApp, PermissionOption.Deny);
  await call;

  return pending.request.details.filter(t => t.label === "publisher").map(t => t.value);
}

describe("PublisherReader", () => {
  afterEach(() => mock.timers.reset());

  it("names the publisher the app's signature does before the one the app list names", async () => {
    const harness = await RuntimeHarness.startAsync();
    const { identity, name } = RuntimeHarness.notes;
    harness.apps.descriptions = new Map([[identity.id, new AppDescription(identity, name, "Signed Corp", null)]]);

    assert.deepEqual(await publishersAskedAsync(harness, RuntimeHarness.notes), ["Signed Corp"]);
  });

  it("leaves the publisher out for the system's own app only", async () => {
    const harness = await RuntimeHarness.startAsync();
    const { identity, name } = RuntimeHarness.files;
    harness.apps.descriptions = new Map([[identity.id, new AppDescription(identity, name, "Example System", null, true)]]);

    assert.deepEqual(await publishersAskedAsync(harness, RuntimeHarness.files), []);
  });

  it("says none for an app nobody signed, whatever the app list named before", async () => {
    const harness = await RuntimeHarness.startAsync();
    const { identity, name } = RuntimeHarness.notes;
    harness.apps.descriptions = new Map([[identity.id, new AppDescription(identity, name, null, null)]]);

    assert.deepEqual(await publishersAskedAsync(harness, RuntimeHarness.notes), ["none"]);
  });

  it("says none for an app the system no longer describes", async () => {
    const harness = await RuntimeHarness.startAsync();

    assert.deepEqual(await publishersAskedAsync(harness, RuntimeHarness.notes), ["none"]);
  });

  it("asks without the publisher once its read passes the time limit, and logs it without the app", async () => {
    const harness = await RuntimeHarness.startAsync();
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    harness.apps.describeWait = held;
    mock.timers.enable({ apis: ["setTimeout"] });
    const reached = harness.apps.nextDescribedAsync();

    const asked = publishersAskedAsync(harness, RuntimeHarness.files);
    await reached;
    mock.timers.tick(TIMEOUT_MS);

    assert.deepEqual(await asked, ["none"]);
    assert.deepEqual(harness.context.written, ["Reading an app's publisher passed its time limit of 3 seconds, so its request names none."]);
    release();
  });

  it("asks without the publisher when its read fails, and logs only the failure's kind", async () => {
    const harness = await RuntimeHarness.startAsync();
    for (const [failure, kind] of [[new TypeError("C:\\Windows\\explorer.exe"), "TypeError"], ["C:\\Windows\\explorer.exe", "string"]] as const) {
      const { promise: held, reject } = Promise.withResolvers<void>();
      harness.apps.describeWait = held;
      const reached = harness.apps.nextDescribedAsync();

      const call = harness.callAsync("computer_request_apps", request(RuntimeHarness.files));
      if (kind === "TypeError")
        await harness.answerAsync(RuntimeHarness.controlScreen, PermissionOption.AllowOnce);
      await reached;
      reject(failure);
      const pending = await harness.answerAsync(RuntimeHarness.controlApp, PermissionOption.Deny);
      await call;

      assert.equal(pending.request.details.find(t => t.label === "publisher")?.value, "none");
      assert.equal(harness.context.written.at(-1), `Reading an app's publisher failed with ${kind}, so its request names none.`);
    }
  });

  it("asks nothing once the call ends while the publisher is read", async () => {
    const harness = await RuntimeHarness.startAsync();
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    harness.apps.describeWait = held;
    const controller = new AbortController();
    const reached = harness.apps.nextDescribedAsync();

    const call = harness.callDirectlyAsync("computer_request_apps", request(RuntimeHarness.files), controller.signal);
    await harness.answerAsync(RuntimeHarness.controlScreen, PermissionOption.AllowOnce);
    await reached;
    controller.abort(ToolAbortReason.Stopped);

    await RuntimeHarness.assertFailsAsync(call, ToolFailureCode.Stopped);
    release();
  });
});
