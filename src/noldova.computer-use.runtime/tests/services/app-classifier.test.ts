/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AppIdentity, AppInfo } from "@noldova/computer-use.runtime";
import { PermissionOption } from "@noldova/desktop.runtime";

import { RuntimeHarness } from "./runtime-harness.fixture.ts";

describe("the app classifier", () => {
  it("knows a Windows program by its file name in any case and a macOS app by its bundle identifier, and any other app as an ordinary one", async () => {
    const harness = await RuntimeHarness.startAsync();
    const tiers: readonly (readonly [AppInfo, string | null])[] = [
      [new AppInfo(new AppIdentity("D:\\Tools\\CHROME.EXE"), "Chrome", null, true, false), "ViewOnly"],
      [new AppInfo(new AppIdentity("C:\\Jts\\TWS.EXE"), "Trader Workstation", null, true, false), "ViewOnly"],
      [new AppInfo(new AppIdentity("C:\\Program Files\\Microsoft VS Code\\Code.exe"), "Code", null, true, false), "ClickOnly"],
      [new AppInfo(AppIdentity.ofMacBundleId("com.install4j.5889-6375-8446-2021"), "Trader Workstation", null, true, false), "ViewOnly"],
      [new AppInfo(AppIdentity.ofMacBundleId("com.install4j.9968-4488-2169-7623.18"), "thinkorswim", null, true, false), "ViewOnly"],
      [new AppInfo(AppIdentity.ofMacBundleId("net.metaquotes.wine.MetaTrader5"), "MetaTrader 5", null, true, false), "ViewOnly"],
      [new AppInfo(AppIdentity.ofMacBundleId("com.jetbrains.rider"), "Rider", null, true, false), "ClickOnly"],
      [new AppInfo(AppIdentity.ofMacBundleId("com.apple.Terminal"), "Terminal", null, true, false), "ClickOnly"],
      [new AppInfo(AppIdentity.ofMacBundleId("com.apple.keychainaccess"), "Keychain Access", null, false, false), null],
      [new AppInfo(new AppIdentity("C:\\Windows\\System32\\SystemSettings.exe"), "Settings", null, false, false), null],
      [new AppInfo(new AppIdentity("C:\\Windows\\System32\\osk.exe"), "On-Screen Keyboard", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Program Files\\Common Files\\Microsoft Shared\\ink\\TabTip.exe"), "Touch Keyboard", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Windows\\SystemApps\\MicrosoftWindows.Client.CBS_cw5n1h2txyewy\\TextInputHost.exe"), "Windows Input Experience", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("com.apple.inputmethod.AssistiveControl"), "Accessibility Keyboard", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("com.apple.CharacterPaletteIM"), "Character Viewer", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("com.apple.KeyboardViewer"), "Keyboard Viewer", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Program Files\\Ditto\\Ditto.exe"), "Ditto", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Program Files\\PowerToys\\PowerToys.PowerLauncher.exe"), "PowerToys Run", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe"), "AutoHotkey", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64_UIA.exe"), "AutoHotkey", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Program Files\\TextExpander\\TextExpander.exe"), "TextExpander", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("org.p0deje.Maccy"), "Maccy", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("io.github.hluk.CopyQ"), "CopyQ", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("com.raycast.macos"), "Raycast", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("com.stairways.keyboardmaestro.engine"), "Keyboard Maestro Engine", null, true, false), null],
      [new AppInfo(AppIdentity.ofMacBundleId("com.apple.ScriptEditor2"), "Script Editor", null, true, false), null],
      [new AppInfo(new AppIdentity("C:\\Tools\\chrome.exe.old"), "Old", null, false, false), "Full"]
    ];
    harness.apps.apps = tiers.map(t => t[0]);

    const call = harness.callAsync("computer_list_apps", {});
    await harness.answerAsync(RuntimeHarness.controlScreen, PermissionOption.AllowOnce);

    assert.deepEqual((await call).structured, {
      apps: tiers.map(([app, tier]) => ({ identity: app.identity.id, name: app.name, publisher: app.publisher, isRunning: app.isRunning, tier, isGranted: false }))
    });
  });

  it("grants a password manager or an app that shows one-time codes at no tier, in the letter case its maker writes", async () => {
    const harness = await RuntimeHarness.startAsync();
    const programs: readonly string[] = [
      "1Password.exe", "Bitwarden.exe", "NordPass.exe", "keeperpasswordmanager.exe", "ProtonPass.exe", "Enpass.exe", "KeePass.exe", "KeePassXC.exe",
      "KeePassX.exe", "KeeWeb.exe", "pwsafe.exe", "PasswordDepot.exe", "Buttercup.exe", "padloc.exe", "passbolt.exe", "authpass.exe",
      "authenticator.exe", "proton-authenticator.exe", "WinAuth.exe"
    ];
    const bundleIds: readonly string[] = [
      "com.1password.1password", "com.agilebits.onepassword7", "com.bitwarden.desktop", "com.bitwarden.beta.desktop", "com.nordsec.nordpass",
      "com.lastpass.lastpassmacdesktop", "com.dashlane.dashlanephonefinal", "com.keepersecurity.passwordmanager", "com.callpod.keepermac.lite",
      "me.proton.pass.electron", "in.sinew.Enpass-Desktop", "com.SiberSystems.RoboForm", "com.sibersystems.RoboFormMac", "org.keepassxc.keepassxc",
      "org.keepassx.keepassx", "com.hicknhacksoftware.MacPass", "com.keepassium.ios", "com.keepassium.ios.pro", "com.keepassium.intune",
      "com.markmcguill.strongbox", "com.markmcguill.strongbox.mac", "com.markmcguill.strongbox.pro", "net.antelle.keeweb", "org.pwsafe.pwsafe",
      "com.app77.pwsafemac", "pw.buttercup.desktop", "app.padloc", "design.codeux.authpass", "com.outercorner.Secrets", "app.elpass.macos",
      "com.safeincloud.Safe-In-Cloud.OSX", "com.mseven.msecuremac", "com.symantec.NortonPasswordManager.combined", "net.zetetic.Strip.mac",
      "com.lunabee.sg.onesafemac", "com.yubico.yubioath", "me.proton.authenticator", "io.ente.auth.mac", "me.tij.Raivo-MacOS",
      "com.NeilSardesai.Step-Two-Mac", "maccatalyst.de.cooperrs.Authenticator"
    ];
    harness.apps.apps = [
      ...programs.map(t => new AppInfo(new AppIdentity(`C:\\Program Files\\Maker\\${t}`), t, null, true, false)),
      ...bundleIds.map(t => new AppInfo(AppIdentity.ofMacBundleId(t), t, null, true, false))
    ];

    const call = harness.callAsync("computer_list_apps", {});
    await harness.answerAsync(RuntimeHarness.controlScreen, PermissionOption.AllowOnce);

    assert.deepEqual((await call).structured, {
      apps: harness.apps.apps.map(t => ({ identity: t.identity.id, name: t.name, publisher: null, isRunning: true, tier: null, isGranted: false }))
    });
  });

  it("knows Ente Auth by its general file name only together with its publisher", async () => {
    const harness = await RuntimeHarness.startAsync();
    const identity = new AppIdentity("C:\\Program Files\\Maker\\Auth.exe");
    const publishers: readonly (string | null)[] = ["ENTE TECHNOLOGIES, INC.", "Example Ltd", null];
    harness.apps.apps = publishers.map(t => new AppInfo(identity, "Auth", t, true, false));

    const call = harness.callAsync("computer_list_apps", {});
    await harness.answerAsync(RuntimeHarness.controlScreen, PermissionOption.AllowOnce);

    assert.deepEqual((await call).structured, {
      apps: publishers.map((t, i) => ({ identity: identity.id, name: "Auth", publisher: t, isRunning: true, tier: i === 0 ? null : "Full", isGranted: false }))
    });
  });
});
