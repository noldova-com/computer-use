/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { tmpdir } from "node:os";
import path from "node:path";

import { ProcessRequest } from "@noldova/desktop.runtime";

import type { IMacSignatureReader } from "../interfaces/i-mac-signature-reader.ts";
import type { IProgramStarter } from "../interfaces/i-program-starter.ts";
import { AppSigner } from "../models/backend/app-signer.ts";
import { Resources } from "../resources.ts";
import { BoundedText } from "./bounded-text.ts";
import { ProgramDeadline } from "./program-deadline.ts";

export class MacCodeSignProgram implements IMacSignatureReader {
  private readonly parameters: readonly string[];
  private readonly program: string;
  private readonly starter: IProgramStarter;
  private readonly timeoutMs: number;

  public constructor(starter: IProgramStarter, program: string, parameters: readonly string[], timeoutMs: number) {
    this.parameters = parameters;
    this.program = program;
    this.starter = starter;
    this.timeoutMs = timeoutMs;
  }

  public async readSignerAsync(bundlePath: string, signal: AbortSignal): Promise<AppSigner | null> {
    const deadline = new ProgramDeadline(signal, this.timeoutMs);
    try {
      const details = await this.runAsync(Resources.macCodeSignParameters, bundlePath, deadline);
      signal.throwIfAborted();
      const authority = (Resources.macAuthorityPattern.exec(details ?? "")?.[1] ?? "").trim();
      const rule = Resources.macSignatureRules.find(t => t.authority.test(authority));
      const publisher = rule?.publisher ?? rule?.authority.exec(authority)?.[1];
      if (rule === undefined || publisher === undefined)
        return null;
      const verified = await this.runAsync([...Resources.macCodeSignVerifyParameters, Resources.formatMacRequirement(rule.requirement, authority)], bundlePath, deadline);
      signal.throwIfAborted();

      return verified === null ? null : new AppSigner(publisher, rule.isSystem);
    } finally {
      deadline.end();
    }
  }

  private async runAsync(parameters: readonly string[], bundlePath: string, deadline: ProgramDeadline): Promise<string | null> {
    const program = await this.starter.startProcessAsync(new ProcessRequest(this.program, [...this.parameters, ...parameters, bundlePath], tmpdir(), {}, [], deadline.signal));
    program.output.resume();
    const [details, exit] = await Promise.all([BoundedText.readAsync(program.errors, Resources.maxCodeSignDetailsLength), program.exited]);
    if (deadline.hasExpired)
      this.starter.log.write(Resources.formatMacCodeSignTimedOut(path.basename(bundlePath)));

    return exit.isClean && !deadline.hasExpired ? details : null;
  }
}
