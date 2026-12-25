/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AppSigner } from "../models/backend/app-signer.ts";

export interface IMacSignatureReader {
  readSignerAsync(bundlePath: string, signal: AbortSignal): Promise<AppSigner | null>;
}
