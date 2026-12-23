/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MacAnswerUnreadableException } from "../exceptions/mac-answer-unreadable.exception.ts";
import { MacScriptEndedException } from "../exceptions/mac-script-ended.exception.ts";
import { MacScriptStartingException } from "../exceptions/mac-script-starting.exception.ts";
import type { IMacAppDescriptionJson } from "../interfaces/i-mac-app-description-json.ts";
import type { IMacAppJson } from "../interfaces/i-mac-app-json.ts";
import type { IMacAppListJson } from "../interfaces/i-mac-app-list-json.ts";
import type { IMacBorderFrameJson } from "../interfaces/i-mac-border-frame-json.ts";
import type { IMacControlSliceJson } from "../interfaces/i-mac-control-slice-json.ts";
import type { IMacControlSpotJson } from "../interfaces/i-mac-control-spot-json.ts";
import type { IMacDisplayJson } from "../interfaces/i-mac-display-json.ts";
import type { IMacGlideStepJson } from "../interfaces/i-mac-glide-step-json.ts";
import type { IMacGrantsJson } from "../interfaces/i-mac-grants-json.ts";
import type { IMacOutcomeJson } from "../interfaces/i-mac-outcome-json.ts";
import type { IMacScriptChannel } from "../interfaces/i-mac-script-channel.ts";
import type { IMacStackedWindowJson } from "../interfaces/i-mac-stacked-window-json.ts";
import type { IMacTargetJson } from "../interfaces/i-mac-target-json.ts";
import type { IMacWindowJson } from "../interfaces/i-mac-window-json.ts";
import type { IMacWindowListJson } from "../interfaces/i-mac-window-list-json.ts";
import { Resources } from "../resources.ts";
import { MacAnswers } from "./mac-answers.ts";
import { ProgramDeadline } from "./program-deadline.ts";

export class MacDesktopApi {
  private readonly channel: IMacScriptChannel;
  private isWatching: boolean = false;

  public constructor(channel: IMacScriptChannel) {
    this.channel = channel;
  }

  public async checkGrantsAsync(signal: AbortSignal): Promise<IMacGrantsJson> {
    return await this.readAsync(Resources.macScriptMethods.checkGrants, {}, MacAnswers.isGrants, signal);
  }

  public async listDisplaysAsync(signal: AbortSignal): Promise<readonly IMacDisplayJson[]> {
    return await this.readAsync(Resources.macScriptMethods.listDisplays, {}, MacAnswers.isDisplays, signal);
  }

  public async showBorderAsync(frames: readonly IMacBorderFrameJson[], color: string, signal: AbortSignal): Promise<void> {
    await this.channel.callAsync(Resources.macScriptMethods.showBorder, { frames, color }, signal);
  }

  public async hideBorderAsync(signal: AbortSignal): Promise<void> {
    await this.channel.callAsync(Resources.macScriptMethods.hideBorder, {}, signal);
  }

  public async getForegroundWindowAsync(signal: AbortSignal): Promise<IMacWindowJson | null> {
    return await this.readAsync(Resources.macScriptMethods.getForegroundWindow, {}, MacAnswers.isWindowOrNull, signal);
  }

  public async listWindowsAsync(signal: AbortSignal): Promise<IMacWindowListJson> {
    return await this.readAsync(Resources.macScriptMethods.listWindows, {}, MacAnswers.isWindowList, signal);
  }

  public async readWindowAsync(windowId: string, signal: AbortSignal): Promise<IMacStackedWindowJson | null> {
    return await this.readAsync(Resources.macScriptMethods.readWindow, { windowId }, MacAnswers.isStackedWindowOrNull, signal);
  }

  public async listAppsAsync(hostPath: string, signal: AbortSignal): Promise<IMacAppListJson> {
    return await this.readAsync(Resources.macScriptMethods.listApps, { hostPath }, MacAnswers.isAppList, signal);
  }

  public async describeAppsAsync(paths: readonly string[], signal: AbortSignal): Promise<readonly IMacAppJson[]> {
    return await this.readAsync(Resources.macScriptMethods.describeApps, { paths }, MacAnswers.isApps, signal);
  }

  public async describeBundleAsync(bundleId: string, iconSize: number, signal: AbortSignal): Promise<IMacAppDescriptionJson | null> {
    return await this.readAsync(Resources.macScriptMethods.describeBundle, { bundleId, iconSize }, MacAnswers.isAppDescriptionOrNull, signal);
  }

  public async startWatchAsync(signal: AbortSignal): Promise<void> {
    await this.channel.callAsync(Resources.macScriptMethods.startWatch, {}, signal);
    this.isWatching = true;
  }

  public async pollWatchAsync(): Promise<boolean> {
    return await MacDesktopApi.runWithDeadlineAsync(Resources.macWatchWaitMs, async t => (await this.readAsync(Resources.macScriptMethods.pollWatch, {}, MacAnswers.isWatchPoll, t)).hasMoved);
  }

  public async stopWatchAsync(): Promise<void> {
    this.isWatching = false;
    try {
      await MacDesktopApi.runWithDeadlineAsync(Resources.macWatchWaitMs, async t => await this.channel.callAsync(Resources.macScriptMethods.stopWatch, {}, t));
    } catch (error) {
      if (!(error instanceof MacScriptStartingException) && !(error instanceof MacScriptEndedException))
        throw error;
    }
  }

  public async readPointerAsync(signal: AbortSignal): Promise<{ readonly x: number; readonly y: number }> {
    return await this.readAsync(Resources.macScriptMethods.readPointer, {}, MacAnswers.isPoint, signal);
  }

  public async glidePointerAsync(target: IMacTargetJson, steps: readonly IMacGlideStepJson[], points: readonly { readonly x: number; readonly y: number }[], signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.glidePointer, { target, steps, points, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async movePointerAsync(target: IMacTargetJson, x: number, y: number, signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.movePointer, { target, x, y, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async clickAsync(target: IMacTargetJson, x: number, y: number, button: string, count: number, modifiers: readonly string[], signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.click, { target, x, y, button, count, modifiers, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async dragAsync(target: IMacTargetJson, fromX: number, fromY: number, toX: number, toY: number, steps: readonly IMacGlideStepJson[], button: string, modifiers: readonly string[], stopPath: string, signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.drag, { target, fromX, fromY, toX, toY, steps, button, modifiers, stopPath, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async releaseAsync(button: string, modifiers: readonly string[]): Promise<void> {
    await MacDesktopApi.runWithDeadlineAsync(Resources.macReleaseWaitMs, async t => await this.channel.callAsync(Resources.macScriptMethods.release, { button, modifiers }, t));
  }

  public async scrollAsync(target: IMacTargetJson, x: number, y: number, deltaX: number, deltaY: number, modifiers: readonly string[], signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.scroll, { target, x, y, deltaX, deltaY, modifiers, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async typeTextAsync(target: IMacTargetJson, text: string, signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.typeText, { target, text, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async pressKeyAsync(target: IMacTargetJson, key: string, modifiers: readonly string[], signal: AbortSignal): Promise<IMacOutcomeJson> {
    return await this.readAsync(Resources.macScriptMethods.pressKey, { target, key, modifiers, watched: this.isWatching }, MacAnswers.isOutcome, signal);
  }

  public async readControlsAsync(target: IMacTargetJson, underHandle: string | null, timeoutMs: number, signal: AbortSignal): Promise<IMacControlSliceJson> {
    return await this.readAsync(Resources.macScriptMethods.readControls, { target, underHandle, timeoutMs }, MacAnswers.isControlSlice, signal);
  }

  public async continueControlsAsync(read: number, signal: AbortSignal): Promise<IMacControlSliceJson> {
    return await this.readAsync(Resources.macScriptMethods.continueControls, { read }, MacAnswers.isControlSlice, signal);
  }

  public async findControlAsync(handle: string, signal: AbortSignal): Promise<IMacControlSpotJson | null> {
    return await this.readAsync(Resources.macScriptMethods.findControl, { handle }, MacAnswers.isControlSpotOrNull, signal);
  }

  public async hitsControlAsync(handle: string, x: number, y: number, timeoutMs: number, signal: AbortSignal): Promise<boolean> {
    return await this.readAsync(Resources.macScriptMethods.hitsControl, { handle, x, y, timeoutMs }, MacAnswers.isBoolean, signal);
  }

  private async readAsync<T>(method: string, parameters: object, isAnswer: (value: unknown) => value is T, signal: AbortSignal): Promise<T> {
    const answer = await this.channel.callAsync(method, parameters, signal);
    if (!isAnswer(answer))
      throw new MacAnswerUnreadableException(method);

    return answer;
  }

  private static async runWithDeadlineAsync<T>(waitMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const deadline = new ProgramDeadline(new AbortController().signal, waitMs);
    try {
      return await run(deadline.signal);
    } finally {
      deadline.end();
    }
  }
}
