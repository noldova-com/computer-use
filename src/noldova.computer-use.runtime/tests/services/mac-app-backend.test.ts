/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { AppSigner, MacScriptFailedException } from "@noldova/computer-use.runtime/macos";
import { ProcessStartFailedException } from "@noldova/desktop.runtime";

import { HangGuard } from "./hang-guard.fixture.ts";
import { MacBackendHarness } from "./mac-backend-harness.fixture.ts";

const NOTES = MacBackendHarness.notes;

after(() => {
  MacBackendHarness.removeStops();
});

describe("the macOS backend's apps", () => {
  it("lists the running apps, then the installed ones, once each by bundle identifier, with the app it runs in marked", async () => {
    const { channel, backend } = MacBackendHarness.start();
    channel.answers.set("listApps", {
      host: "com.example.Host",
      running: ["/Applications/Notes.app", "/Applications/Host.app"],
      installed: ["/Applications/Notes.app", "/Applications/Old/Notes.app", "/Applications/Maps.app"]
    });
    const described: ReadonlyMap<unknown, object> = new Map([
      ["/Applications/Notes.app", { bundleId: "com.example.Notes", name: "Notes" }],
      ["/Applications/Host.app", { bundleId: "com.example.host", name: "Host" }],
      ["/Applications/Old/Notes.app", { bundleId: "com.example.notes", name: "Notes again" }],
      ["/Applications/Maps.app", { bundleId: "com.example.maps", name: "Maps" }]
    ]);
    channel.answers.setBy("describeApps", t => {
      const paths = t.get("paths");
      assert.ok(Array.isArray(paths));

      return paths.map(path => described.get(path));
    });

    const apps = await backend.apps.listAppsAsync(HangGuard.signal());

    assert.deepEqual(channel.named("listApps"), [{ hostPath: "/Applications/Host.app" }]);
    assert.deepEqual(channel.named("describeApps"), [
      { paths: ["/Applications/Notes.app", "/Applications/Host.app"] },
      { paths: ["/Applications/Old/Notes.app", "/Applications/Maps.app"] }
    ]);
    assert.deepEqual(apps.map(t => [t.identity.id, t.name, t.publisher, t.isRunning, t.isHost]), [
      ["com.example.notes", "Notes", null, true, false],
      ["com.example.host", "Host", null, true, true],
      ["com.example.maps", "Maps", null, false, false]
    ]);
  });

  it("marks no app as the host outside any app bundle", async () => {
    const { channel, backend } = MacBackendHarness.start();
    channel.answers.set("listApps", { host: "", running: ["/Applications/Notes.app"], installed: [] });
    channel.answers.set("describeApps", [{ bundleId: "com.example.notes", name: "Notes" }]);

    assert.deepEqual((await backend.apps.listAppsAsync(HangGuard.signal())).map(t => t.isHost), [false]);
  });

  it("describes many installed apps in several calls, so no call's time grows with the number of apps and another call waits for a few apps at most", async () => {
    const { channel, backend } = MacBackendHarness.start();
    const paths = Array.from({ length: 87 }, (_, i) => `/Applications/App ${i}.app`);
    channel.answers.set("listApps", { host: "", running: [], installed: paths });
    channel.answers.setBy("describeApps", t => {
      const asked = t.get("paths");
      assert.ok(Array.isArray(asked) && asked.length <= 16);

      return asked.map(path => ({ bundleId: `com.example.app-${paths.indexOf(path)}`, name: path }));
    });

    const apps = await backend.apps.listAppsAsync(HangGuard.signal());

    assert.deepEqual(apps.map(t => t.name), paths);
    assert.equal(channel.named("describeApps").length, 6);
  });

  it("sends the next apps to describe only once the last ones are answered, so another call goes out between them", async () => {
    const { channel, backend } = MacBackendHarness.start();
    const started = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<void>();
    channel.answers.set("listApps", { host: "", running: [], installed: Array.from({ length: 40 }, (_, i) => `/Applications/App ${i}.app`) });
    channel.answers.setBy("describeApps", async () => {
      started.resolve();
      await answer.promise;

      return [];
    });

    const listed = backend.apps.listAppsAsync(HangGuard.signal());
    await started.promise;
    await backend.border.hideAsync(HangGuard.signal());
    assert.deepEqual(channel.calls.map(t => t.method), ["listApps", "describeApps", "hideBorder"]);
    answer.resolve();
    await listed;

    assert.deepEqual(channel.calls.map(t => t.method), ["listApps", "describeApps", "hideBorder", "describeApps", "describeApps"]);
  });

  it("describes no further apps once the call has ended", async () => {
    const { channel, backend } = MacBackendHarness.start();
    const controller = new AbortController();
    channel.answers.set("listApps", { host: "", running: [], installed: Array.from({ length: 40 }, (_, i) => `/Applications/App ${i}.app`) });
    channel.answers.setBy("describeApps", () => {
      controller.abort();

      return [];
    });

    await assert.rejects(backend.apps.listAppsAsync(controller.signal), { name: "AbortError" });
    assert.equal(channel.named("describeApps").length, 1);
  });

  it("lists nothing once the call has ended", async () => {
    const { channel, backend } = MacBackendHarness.start();

    await assert.rejects(backend.apps.listAppsAsync(AbortSignal.abort()), { name: "AbortError" });
    assert.deepEqual(channel.calls, []);
  });

  it("describes an app by its bundle's name, with the icon the script draws at the size asked and its bundle's signer as publisher", async () => {
    const { channel, signatures, backend } = MacBackendHarness.start();
    channel.answers.set("describeBundle", { name: "Notes", path: "/Applications/Notes.app", icon: Buffer.from([137, 80, 78, 71]).toString("base64") });
    signatures.signers.set("/Applications/Notes.app", new AppSigner("Example Corp", true));

    const app = await backend.apps.describeAppAsync(NOTES, 64, HangGuard.signal());

    assert.deepEqual(channel.named("describeBundle"), [{ bundleId: "com.example.notes", iconSize: 64 }]);
    assert.deepEqual(signatures.read, ["/Applications/Notes.app"]);
    assert.deepEqual([app?.identity, app?.name, app?.publisher, app?.isSystem, [...app?.icon ?? []]], [NOTES, "Notes", "Example Corp", true, [137, 80, 78, 71]]);
  });

  it("describes an app without an icon when the script draws none, and without a publisher when its bundle has no signer", async () => {
    const { channel, backend } = MacBackendHarness.start();
    channel.answers.set("describeBundle", { name: "Notes", path: "/Applications/Notes.app", icon: null });

    const app = await backend.apps.describeAppAsync(NOTES, 64, HangGuard.signal());

    assert.deepEqual([app?.icon, app?.publisher, app?.isSystem], [null, null, false]);
  });

  it("describes an app without a publisher when its signature can't be read", async () => {
    const { channel, signatures, backend } = MacBackendHarness.start();
    channel.answers.set("describeBundle", { name: "Notes", path: "/Applications/Notes.app", icon: null });
    signatures.failure = new ProcessStartFailedException("codesign");

    const app = await backend.apps.describeAppAsync(NOTES, 64, HangGuard.signal());

    assert.deepEqual([app?.name, app?.publisher], ["Notes", null]);
  });

  it("fails a description with any other failure of the signature's read", async () => {
    const { channel, signatures, backend } = MacBackendHarness.start();
    channel.answers.set("describeBundle", { name: "Notes", path: "/Applications/Notes.app", icon: null });
    const failure = new Error("codesign's output broke");
    signatures.failure = failure;

    await assert.rejects(backend.apps.describeAppAsync(NOTES, 64, HangGuard.signal()), (error: unknown) => error === failure);
  });

  it("rejects with the caller's reason when the caller ends the call during the signature's read", async () => {
    const { channel, signatures, backend } = MacBackendHarness.start();
    const controller = new AbortController();
    const reason = new Error("the caller left");
    channel.answers.set("describeBundle", { name: "Notes", path: "/Applications/Notes.app", icon: null });
    signatures.during = () => controller.abort(reason);
    signatures.failure = new Error("codesign was stopped");

    await assert.rejects(backend.apps.describeAppAsync(NOTES, 64, controller.signal), reason);
  });

  it("asks no signer for an app the script doesn't describe", async () => {
    const { signatures, backend } = MacBackendHarness.start();

    assert.equal(await backend.apps.describeAppAsync(NOTES, 64, HangGuard.signal()), null);
    assert.deepEqual(signatures.read, []);
  });

  it("fails a description with the script's failure, such as an icon it couldn't draw, asking no signer", async () => {
    const { channel, signatures, backend } = MacBackendHarness.start();
    channel.failures.add("describeBundle");

    await assert.rejects(backend.apps.describeAppAsync(NOTES, 64, HangGuard.signal()),
      (error: unknown) => error instanceof MacScriptFailedException && error.method === "describeBundle" && error.scriptMessage === "describeBundle failed");
    assert.deepEqual(signatures.read, []);
  });

  it("describes nothing once the call has ended, before or during the script's answer", async () => {
    const { channel, backend } = MacBackendHarness.start();
    const controller = new AbortController();
    channel.answers.setBy("describeBundle", () => {
      controller.abort();

      return { name: "Notes", path: "/Applications/Notes.app", icon: null };
    });

    await assert.rejects(backend.apps.describeAppAsync(NOTES, 64, AbortSignal.abort()), { name: "AbortError" });
    assert.deepEqual(channel.calls, []);
    await assert.rejects(backend.apps.describeAppAsync(NOTES, 64, controller.signal), { name: "AbortError" });
  });
});
