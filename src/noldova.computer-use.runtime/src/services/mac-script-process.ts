/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { tmpdir } from "node:os";
import { finished } from "node:stream/promises";

import { type OwnedProcess, ProcessRequest } from "@noldova/desktop.runtime";

import { MacScriptClosedException } from "../exceptions/mac-script-closed.exception.ts";
import type { MacScriptEndedException } from "../exceptions/mac-script-ended.exception.ts";
import { MacScriptExitedException } from "../exceptions/mac-script-exited.exception.ts";
import { MacScriptFailedException } from "../exceptions/mac-script-failed.exception.ts";
import { MacScriptInputFailedException } from "../exceptions/mac-script-input-failed.exception.ts";
import { MacScriptLineUnreadableException } from "../exceptions/mac-script-line-unreadable.exception.ts";
import { MacScriptOutputFailedException } from "../exceptions/mac-script-output-failed.exception.ts";
import { MacScriptStartFailedException } from "../exceptions/mac-script-start-failed.exception.ts";
import { MacScriptTimedOutException } from "../exceptions/mac-script-timed-out.exception.ts";
import type { IMacScriptChannel } from "../interfaces/i-mac-script-channel.ts";
import type { IProgramStarter } from "../interfaces/i-program-starter.ts";
import { MacScriptProgress } from "../models/mac-script-progress.ts";
import { Resources } from "../resources.ts";

interface IPendingCall {
  readonly id: number;
  readonly method: string;
  readonly reject: (error: Error) => void;
  readonly resolve: (value: unknown) => void;
  timer: NodeJS.Timeout | undefined;
}

export class MacScriptProcess implements IMacScriptChannel {
  private readonly begun: Map<number, number> = new Map();
  private readonly parameters: readonly string[];
  private readonly pending: Map<number, IPendingCall> = new Map();
  private readonly program: string;
  private readonly starter: IProgramStarter;
  private readonly timeoutMs: number;
  private child: Promise<OwnedProcess> | null = null;
  private nextId: number = 1;
  private readyAt: number | null = null;
  private requestedAt: number = 0;
  private spawn: AbortController | null = null;
  private startedAt: number | null = null;
  private startupTimer: NodeJS.Timeout | undefined = undefined;

  public constructor(starter: IProgramStarter, program: string, parameters: readonly string[], timeoutMs: number) {
    this.parameters = parameters;
    this.program = program;
    this.starter = starter;
    this.timeoutMs = timeoutMs;
  }

  public warmUp(): void {
    if (this.child === null)
      void this.startAsync();
  }

  public async callAsync(method: string, parameters: object): Promise<unknown> {
    const starting = this.child ?? this.startAsync();
    const id = this.nextId++;
    const line = JSON.stringify({ id, method, parameters }).replace(Resources.nonAsciiPattern, MacScriptProcess.escape) + Resources.lineBreak;

    return await new Promise((resolve, reject) => {
      const call: IPendingCall = { id, method, reject, resolve, timer: undefined };
      this.pending.set(id, call);
      if (this.readyAt !== null)
        this.timeCall(starting, call);
      starting.then(t => void (this.pending.has(id) && t.input.write(line)), () => undefined);
    });
  }

  public async closeAsync(): Promise<void> {
    const starting = this.child;
    if (starting === null)
      return;

    this.end(starting, () => new MacScriptClosedException());
    if (this.startedAt !== null)
      await starting.then(async t => await t.exited);
  }

  private timeCall(child: Promise<OwnedProcess>, call: IPendingCall): void {
    call.timer = setTimeout(() => {
      const progress = this.progressOf(call.id);
      this.end(child, () => new MacScriptTimedOutException(call.method, this.timeoutMs, progress));
    }, this.timeoutMs);
  }

  private startAsync(): Promise<OwnedProcess> {
    this.requestedAt = Date.now();
    this.spawn = new AbortController();
    const starting = this.starter.startProcessAsync(new ProcessRequest(this.program, this.parameters, tmpdir(), {}, [], this.spawn.signal));
    this.child = starting;
    this.begun.clear();
    this.readyAt = null;
    this.startedAt = null;
    this.startupTimer = setTimeout(() => {
      const progress = new MacScriptProgress(MacScriptProcess.ageOf(this.startedAt, Date.now()), null, null);
      this.starter.log.write(Resources.formatMacScriptTimedOut("", Resources.macStartupTimeoutMs, progress));
      this.end(starting, method => new MacScriptTimedOutException(method, Resources.macStartupTimeoutMs, progress));
    }, Resources.macStartupTimeoutMs);
    starting.then(t => this.watch(starting, t), (error: unknown) => this.end(starting, () => new MacScriptStartFailedException(error)));

    return starting;
  }

  private watch(starting: Promise<OwnedProcess>, child: OwnedProcess): void {
    if (this.child === starting)
      this.startedAt = Date.now();
    child.input.on("error", (error: unknown) => this.end(starting, () => new MacScriptInputFailedException(error)));
    let lastError = "";
    let partialError = "";
    child.errors.setEncoding(Resources.textEncoding);
    child.errors.on("data", (chunk: string) => {
      const lines = `${partialError}${chunk}`.split(Resources.lineBreak);
      partialError = lines.splice(-1).join("").slice(0, Resources.macScriptMaxErrorLength);
      for (const line of lines.slice(-1))
        lastError = line.slice(0, Resources.macScriptMaxErrorLength);
    });
    let partial = "";
    void Promise.all([child.exited, finished(child.errors), finished(child.output)]).then(([exit]) => {
      if (this.child === starting && partial !== "")
        this.answer(starting, partial);
      this.end(starting, () => new MacScriptExitedException(exit, partialError === "" ? lastError : partialError));
    }, (error: unknown) => this.end(starting, () => new MacScriptOutputFailedException(error)));
    child.output.setEncoding(Resources.textEncoding);
    child.output.on("data", (chunk: string) => {
      const lines = `${partial}${chunk}`.split(Resources.lineBreak);
      partial = lines.splice(-1).join("");
      for (const line of lines)
        if (this.child === starting)
          this.answer(starting, line);
      if (this.child === starting && partial.length > Resources.macScriptMaxLineLength) {
        const length = partial.length;
        partial = "";
        this.end(starting, () => new MacScriptLineUnreadableException(length));
      }
    });
  }

  private answer(child: Promise<OwnedProcess>, line: string): void {
    if (line.length > Resources.macScriptMaxLineLength) {
      this.end(child, () => new MacScriptLineUnreadableException(line.length));
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      this.end(child, () => new MacScriptLineUnreadableException(line.length));
      return;
    }
    const answer = typeof value === "object" ? value : null;
    if (answer !== null && "ready" in answer && answer.ready === true && this.readyAt === null) {
      clearTimeout(this.startupTimer);
      this.readyAt = Date.now();
      for (const waiting of this.pending.values())
        this.timeCall(child, waiting);
      if (this.readyAt - this.requestedAt > Resources.macSlowStartMs && this.startedAt !== null
        && "entry" in answer && typeof answer.entry === "number" && "frameworks" in answer && typeof answer.frameworks === "number"
        && "appKit" in answer && typeof answer.appKit === "number")
        this.starter.log.write(Resources.formatMacSlowStart(this.requestedAt, this.startedAt, answer.entry, answer.frameworks, answer.appKit, this.readyAt));
      return;
    }
    if (answer !== null && "begun" in answer && typeof answer.begun === "number") {
      this.begun.set(answer.begun, Date.now());
      return;
    }
    const call = answer !== null && "id" in answer && typeof answer.id === "number" ? this.pending.get(answer.id) : undefined;
    const error = answer !== null && "error" in answer ? answer.error : undefined;
    if (answer === null || call === undefined || (error !== undefined && typeof error !== "string")) {
      this.end(child, () => new MacScriptLineUnreadableException(line.length));
      return;
    }

    this.begun.delete(call.id);
    this.pending.delete(call.id);
    clearTimeout(call.timer);
    if (typeof error === "string")
      call.reject(new MacScriptFailedException(call.method, error));
    else
      call.resolve("result" in answer ? answer.result : undefined);
  }

  private progressOf(id: number): MacScriptProgress {
    const now = Date.now();

    return new MacScriptProgress(MacScriptProcess.ageOf(this.startedAt, now), MacScriptProcess.ageOf(this.readyAt, now),
      MacScriptProcess.ageOf(this.begun.get(id) ?? null, now));
  }

  private static ageOf(at: number | null, now: number): number | null {
    return at === null ? null : now - at;
  }

  private static escape(character: string): string {
    return Array.from({ length: character.length }, (_, i) => Resources.formatUnicodeEscape(character.charCodeAt(i))).join("");
  }

  private end(child: Promise<OwnedProcess>, ended: (method: string) => MacScriptEndedException): void {
    if (this.child !== child)
      return;

    clearTimeout(this.startupTimer);
    this.child = null;
    if (this.startedAt === null)
      this.spawn?.abort();
    this.spawn = null;
    child.then(async t => await t.stopAsync().catch((error: unknown) => this.starter.log.write(Resources.formatMacScriptStopFailed(String(error)))), () => undefined);
    const calls = [...this.pending.values()];
    this.pending.clear();
    for (const call of calls) {
      clearTimeout(call.timer);
      call.reject(ended(call.method));
    }
  }
}
