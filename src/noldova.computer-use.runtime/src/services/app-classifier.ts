/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AppInfo } from "../models/backend/app-info.ts";
import { AppCategory } from "../models/app-category.ts";
import { Resources } from "../resources.ts";

export class AppClassifier {
  private static readonly categories: ReadonlyMap<string, AppCategory> = new Map<string, AppCategory>([
    ...Resources.browserAppIds.map(t => [t, AppCategory.Browser] as const),
    ...Resources.tradingAppIds.map(t => [t, AppCategory.Trading] as const),
    ...Resources.terminalAppIds.map(t => [t, AppCategory.Terminal] as const),
    ...Resources.codeEditorAppIds.map(t => [t, AppCategory.CodeEditor] as const),
    ...Resources.fileManagerAppIds.map(t => [t, AppCategory.FileManager] as const),
    ...Resources.inputHelperAppIds.map(t => [t, AppCategory.InputHelper] as const),
    ...Resources.systemPromptAppIds.map(t => [t, AppCategory.SystemPrompt] as const),
    ...Resources.systemSettingsAppIds.map(t => [t, AppCategory.SystemSettings] as const),
    ...Resources.credentialStoreAppIds.map(t => [t, AppCategory.CredentialStore] as const)
  ]);

  public classify(app: AppInfo): AppCategory {
    const id = app.identity.id;
    const name = id.slice(Math.max(id.lastIndexOf(Resources.windowsPathSeparator), id.lastIndexOf(Resources.posixPathSeparator)) + 1).toLowerCase();
    if (name === Resources.enteAuthProgram && app.publisher?.toLowerCase() === Resources.enteAuthPublisher)
      return AppCategory.CredentialStore;

    return AppClassifier.categories.get(name) ?? AppCategory.Other;
  }
}
