/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ProcessStartException } from "@noldova/desktop.runtime";

import type { IAppBackend } from "../interfaces/backend/i-app-backend.ts";
import type { IMacAppJson } from "../interfaces/i-mac-app-json.ts";
import type { IMacSignatureReader } from "../interfaces/i-mac-signature-reader.ts";
import { AppDescription } from "../models/backend/app-description.ts";
import { AppIdentity } from "../models/backend/app-identity.ts";
import { AppInfo } from "../models/backend/app-info.ts";
import type { AppSigner } from "../models/backend/app-signer.ts";
import { Resources } from "../resources.ts";
import { BackendAnswers } from "./backend-answers.ts";
import type { MacDesktopApi } from "./mac-desktop-api.ts";

export class MacAppBackend implements IAppBackend {
  private readonly api: MacDesktopApi;
  private readonly hostPath: string;
  private readonly signatures: IMacSignatureReader;

  public constructor(api: MacDesktopApi, signatures: IMacSignatureReader, hostPath: string) {
    this.api = api;
    this.hostPath = hostPath;
    this.signatures = signatures;
  }

  public async listAppsAsync(signal: AbortSignal): Promise<readonly AppInfo[]> {
    signal.throwIfAborted();
    const list = await this.api.listAppsAsync(this.hostPath, signal);
    const runningApps = await this.describeAppsAsync([...new Set(list.running)], signal);
    const installedApps = await this.describeAppsAsync([...new Set(list.installed)].filter(t => !list.running.includes(t)), signal);
    const running = new Set(runningApps.map(t => AppIdentity.ofMacBundleId(t.bundleId).id));
    const host = list.host === "" ? null : AppIdentity.ofMacBundleId(list.host).id;
    const apps = new Map<string, AppInfo>();
    for (const app of [...runningApps, ...installedApps]) {
      const identity = AppIdentity.ofMacBundleId(app.bundleId);
      if (!apps.has(identity.id))
        apps.set(identity.id, BackendAnswers.read(Resources.macScriptMethods.describeApps, app, () => new AppInfo(identity, app.name, null, running.has(identity.id), identity.id === host)));
    }

    return [...apps.values()];
  }

  public async describeAppAsync(identity: AppIdentity, iconSize: number, signal: AbortSignal): Promise<AppDescription | null> {
    signal.throwIfAborted();
    const app = await this.api.describeBundleAsync(identity.id, iconSize, signal);
    signal.throwIfAborted();
    if (app === null)
      return null;
    const signer = await this.readSignerAsync(app.path, signal);

    return BackendAnswers.read(Resources.macScriptMethods.describeBundle, app,
      () => new AppDescription(identity, app.name, signer?.name ?? null, app.icon === null ? null : new Uint8Array(Buffer.from(app.icon, Resources.base64Encoding)), signer?.isSystem));
  }

  private async describeAppsAsync(paths: readonly string[], signal: AbortSignal): Promise<readonly IMacAppJson[]> {
    const apps: IMacAppJson[] = [];
    for (let index = 0; index < paths.length; index += Resources.macDescribedAppCount) {
      signal.throwIfAborted();
      apps.push(...await this.api.describeAppsAsync(paths.slice(index, index + Resources.macDescribedAppCount), signal));
    }
    signal.throwIfAborted();

    return apps;
  }

  private async readSignerAsync(bundlePath: string, signal: AbortSignal): Promise<AppSigner | null> {
    try {
      return await this.signatures.readSignerAsync(bundlePath, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof ProcessStartException))
        throw error;

      return null;
    }
  }
}
