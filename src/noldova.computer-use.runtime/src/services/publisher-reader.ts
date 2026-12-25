/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AppDescription } from "../models/backend/app-description.ts";
import type { AppInfo } from "../models/backend/app-info.ts";
import { Resources } from "../resources.ts";
import type { AppsService } from "./apps-service.ts";
import { CallFailures } from "./call-failures.ts";
import { ProgramDeadline } from "./program-deadline.ts";

export class PublisherReader {
  private readonly apps: AppsService;
  private readonly write: (line: string) => void;

  public constructor(apps: AppsService, write: (line: string) => void) {
    this.apps = apps;
    this.write = write;
  }

  public async readAsync(app: AppInfo, signal: AbortSignal): Promise<string | null> {
    const description = await this.describeAsync(app, signal);

    return description?.isSystem === true ? null : description?.publisher ?? Resources.noPublisher;
  }

  private async describeAsync(app: AppInfo, signal: AbortSignal): Promise<AppDescription | null> {
    const deadline = new ProgramDeadline(signal, Resources.publisherTimeoutMs);
    let description: AppDescription | null = null;
    try {
      description = await this.apps.describeAsync(app.identity.id, deadline.signal);
    } catch (error) {
      if (signal.aborted)
        throw CallFailures.ofAbort(signal, false, error);
      this.write(deadline.hasExpired ? Resources.publisherTimedOut : Resources.formatPublisherFailed(error instanceof Error ? error.name : typeof error));
    } finally {
      deadline.end();
    }

    return description;
  }
}
