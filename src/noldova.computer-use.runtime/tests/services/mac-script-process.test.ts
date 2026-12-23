/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { finished } from "node:stream/promises";
import { after, afterEach, before, describe, it, mock } from "node:test";

import {
  MacBackend,
  MacScriptClosedException,
  MacScriptExitedException,
  MacScriptFailedException,
  MacScriptInputFailedException,
  MacScriptLineUnreadableException,
  MacScriptOutputFailedException,
  MacScriptProcess,
  MacScriptStartFailedException,
  MacScriptStartingException,
  MacScriptTimedOutException
} from "@noldova/computer-use.runtime/macos";
import { type OwnedProcess, ProcessStartFailedException, ToolAbortReason } from "@noldova/desktop.runtime";

import { ProgramStarterDouble } from "../doubles/program-starter-double.fixture.ts";
import { MacScriptFixture } from "./mac-script.fixture.ts";

const script = MacScriptFixture.script;
const TIMEOUT_MS = MacScriptFixture.timeoutMs;
const LONG_STEP_MS = 40_000;
const DEADLINE_MS = 30_000;
const EXIT_READ_MS = 1000;
const MAX_LINE_LENGTH = 4 * 1024 * 1024;
const ECHOED = { parameters: {}, isAscii: true };

before(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"] });
});

after(() => {
  mock.timers.reset();
});

describe("MacScriptProcess, answering over one process", { concurrency: true }, () => {
  const starter = new ProgramStarterDouble();
  const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);

  after(async () => {
    await channel.closeAsync();
  });

  it("answers each call with its result, sending every character as ASCII", async () => {
    const parameters = { text: "\u007fé 😀\n\t\"", count: 2 };

    assert.deepEqual(await channel.callAsync("echo", parameters, MacScriptFixture.openSignal()), { parameters, isAscii: true });
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
  });

  it("answers calls that wait together, each with its own result", async () => {
    const results = await Promise.all([1, 2, 3].map(t => channel.callAsync("echo", { t }, MacScriptFixture.openSignal())));

    assert.deepEqual(results, [1, 2, 3].map(t => ({ parameters: { t }, isAscii: true })));
  });

  it("answers no value for an answer without a result, as a method that returns nothing gives, and null for a null result", async () => {
    assert.deepEqual([await channel.callAsync("empty", {}, MacScriptFixture.openSignal()), await channel.callAsync("none", {}, MacScriptFixture.openSignal())], [undefined, null]);
  });

  it("fails the call with the error the process answers, and keeps the process", async () => {
    await assert.rejects(channel.callAsync("fail", {}, MacScriptFixture.openSignal()), MacScriptFailedException);
    await assert.rejects(channel.callAsync("fail", {}, MacScriptFixture.openSignal()), { method: "fail", scriptMessage: "The method failed." });
    assert.deepEqual(await channel.callAsync("echo", { t: 1 }, MacScriptFixture.openSignal()), { parameters: { t: 1 }, isAscii: true });
    assert.equal(starter.requests.length, 1);
  });
});

describe("MacScriptProcess", { concurrency: true }, () => {
  for (const [method, line] of [["garbage", "not json"], ["null", "null"], ["number", "42"], ["stranger", "{\"id\":1002,\"result\":1}"], ["badError", "{\"id\":2,\"error\":5}"]] as const)
    it(`ends the process when it answers a line it can't match (${method}), and starts a new one at the next call`, () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
      const expected = `The macOS input process answered a line of ${line.length} characters that the module can't read.`;
      const calls = [channel.callAsync("hang", {}, MacScriptFixture.openSignal()), channel.callAsync(method, {}, MacScriptFixture.openSignal())];

      await Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptLineUnreadableException, expected)));
      await Promise.all(calls.map(async t => await assert.rejects(t, { length: line.length })));
      assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
      assert.equal(starter.requests.length, 2);
    }));

  it("reads an answer line of the longest length it reads", () => MacScriptFixture.withProcessAsync(async channel => {
    const result = await channel.callAsync("long", { length: MAX_LINE_LENGTH }, MacScriptFixture.openSignal());

    assert.equal(typeof result === "string" ? result.length : null, MAX_LINE_LENGTH - JSON.stringify({ id: 1, result: "" }).length);
  }));

  it("ends the process once an answer sent in chunks with no line break passes the longest line it reads, without waiting for the break", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    const calls = [channel.callAsync("hang", {}, MacScriptFixture.openSignal()), channel.callAsync("endless", { length: MAX_LINE_LENGTH }, MacScriptFixture.openSignal())];

    await Promise.all(calls.map(async t => await assert.rejects(t, MacScriptLineUnreadableException)));
    await Promise.all(calls.map(async t => await assert.rejects(t, (error: unknown) =>
      error instanceof MacScriptLineUnreadableException && error.length > MAX_LINE_LENGTH && error.length <= MAX_LINE_LENGTH + 64 * 1024)));
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  it("ends the process at once when it answers a line longer than it reads, naming only the length", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    const calls = [channel.callAsync("hang", {}, MacScriptFixture.openSignal()), channel.callAsync("long", { length: MAX_LINE_LENGTH + 1 }, MacScriptFixture.openSignal())];

    await Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptLineUnreadableException,
      `The macOS input process answered a line of ${MAX_LINE_LENGTH + 1} characters that the module can't read.`)));
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  it("fails the waiting calls with the exit code when the process ends", () => MacScriptFixture.withProcessAsync(async channel => {
    const calls = [channel.callAsync("hang", {}, MacScriptFixture.openSignal()), channel.callAsync("exit", {}, MacScriptFixture.openSignal())];

    await Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptExitedException, "The macOS input process ended (3).")));
    await Promise.all(calls.map(async t => await assert.rejects(t, (error: unknown) => error instanceof MacScriptExitedException && error.exit.code === 3 && error.exit.signal === null && error.lastError === "")));
  }));

  it("names the last line the process wrote to its errors when it ends", () => MacScriptFixture.withProcessAsync(async channel => {
    await MacScriptFixture.assertEndedAsync(channel.callAsync("exitWithError", {}, MacScriptFixture.openSignal()), MacScriptExitedException, "The macOS input process ended (4): last line");
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
  }));

  it("keeps only the first 4,096 characters of the last line the process wrote to its errors, one with no line break included", () => MacScriptFixture.withProcessAsync(async channel => {
    const kept = "x".repeat(4096);
    const ended = channel.callAsync("exitWithLongError", { length: 100_000 }, MacScriptFixture.openSignal());

    await MacScriptFixture.assertEndedAsync(ended, MacScriptExitedException, `The macOS input process ended (4): ${kept}`);
    await assert.rejects(ended, (error: unknown) => error instanceof MacScriptExitedException && error.lastError === kept);
  }));

  it("answers a last line the process writes with no line break before it ends", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    assert.equal(await channel.callAsync("unterminated", {}, MacScriptFixture.openSignal()), "last");
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  for (const [name, streamOf] of [["errors", (t: OwnedProcess) => t.errors], ["answers", (t: OwnedProcess) => t.output]] as const)
    it(`fails the waiting calls with the stream's error when the process's ${name} can't be read, and starts a new process at the next call`, async () => {
      const starter = new ProgramStarterDouble();
      const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
      await channel.callAsync("echo", {}, MacScriptFixture.openSignal());
      const failure = new Error("The pipe broke.");
      const waiting = channel.callAsync("hang", {}, MacScriptFixture.openSignal());
      const program = starter.programs[0];
      assert.ok(program !== undefined);

      streamOf(program).emit("error", failure);
      await MacScriptFixture.assertEndedAsync(waiting, MacScriptOutputFailedException, "The macOS input process's answers or errors couldn't be read: Error: The pipe broke.");
      await assert.rejects(waiting, { cause: failure });
      assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
      await channel.closeAsync();
      await starter.endAsync();
    });

  it("fails the call when the program can't start", async () => {
    const channel = new MacScriptProcess(new ProgramStarterDouble(), path.join(tmpdir(), `missing-${randomUUID()}`), [], TIMEOUT_MS);

    await MacScriptFixture.assertEndedAsync(channel.callAsync("echo", {}, MacScriptFixture.openSignal()), MacScriptStartFailedException, /^The macOS input process couldn't be started: /u);
    await channel.closeAsync();
  });

  it("starts its program through the context, in the temporary folder, once for the calls it answers", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);

    await channel.callAsync("echo", {}, MacScriptFixture.openSignal());
    await channel.callAsync("echo", {}, MacScriptFixture.openSignal());
    await channel.closeAsync();

    assert.deepEqual(starter.requests.map(t => [t.program, t.arguments, t.workingFolder]), [[process.execPath, [script], tmpdir()]]);
  });

  it("fails the call when the context refuses to start the program, or as closed when it closes while the program starts", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    const refusal = new ProcessStartFailedException(process.execPath);
    starter.failure = refusal;
    const refused = channel.callAsync("echo", {}, MacScriptFixture.openSignal());

    await MacScriptFixture.assertEndedAsync(refused, MacScriptStartFailedException, `The macOS input process couldn't be started: ${String(refusal)}`);
    await assert.rejects(refused, { cause: refusal });
    starter.failure = new ProcessStartFailedException(process.execPath);
    const call = MacScriptFixture.assertEndedAsync(channel.callAsync("echo", {}, MacScriptFixture.openSignal()), MacScriptClosedException, "The macOS input process was closed.");
    await channel.closeAsync();
    await call;
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    await channel.closeAsync();
  });

  it("fails the waiting calls with the stream's error when a request can't be written, and starts a new process at the next call", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    await channel.callAsync("echo", {}, MacScriptFixture.openSignal());
    const failure = new Error("The pipe has closed.");
    const waiting = channel.callAsync("hang", {}, MacScriptFixture.openSignal());

    starter.programs[0]?.input.emit("error", failure);
    await MacScriptFixture.assertEndedAsync(waiting, MacScriptInputFailedException, "A request couldn't be written to the macOS input process: Error: The pipe has closed.");
    await assert.rejects(waiting, { cause: failure });
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    await channel.closeAsync();
    await starter.endAsync();
  });

  it("writes to the module's log a program that wouldn't stop, and still fails the waiting calls", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    await channel.callAsync("echo", {}, MacScriptFixture.openSignal());
    starter.stopFailure = new Error("The program wouldn't stop.");
    const written = starter.nextWriteAsync();
    const waiting = MacScriptFixture.assertEndedAsync(channel.callAsync("hang", {}, MacScriptFixture.openSignal()), MacScriptClosedException, "The macOS input process was closed.");

    await channel.closeAsync();
    await waiting;
    assert.equal(await written, "The macOS input process couldn't be stopped: Error: The program wouldn't stop.");
    assert.equal(starter.written.length, 1);
  });

  it("fails the waiting calls when it closes, and closes again without a process", async () => {
    const channel = new MacScriptProcess(new ProgramStarterDouble(), process.execPath, [script], TIMEOUT_MS);
    await channel.closeAsync();
    const waiting = MacScriptFixture.assertEndedAsync(channel.callAsync("hang", {}, MacScriptFixture.openSignal()), MacScriptClosedException, "The macOS input process was closed.");

    await channel.closeAsync();
    await waiting;
    await channel.closeAsync();
  });
});

describe("MacScriptProcess, on the test's clock", () => {
  afterEach(async () => await MacScriptFixture.endAllAsync());

  it("gives calls waiting through a slow start their full time and logs the phases once", async () => {
    const starter = new MacScriptFixture();
    const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
    const start = Date.now();
    channel.warmUp();
    channel.warmUp();
    const first = channel.callAsync("echo", {}, MacScriptFixture.openSignal());
    mock.timers.tick(100);
    await Promise.all(starter.starts);
    const program = starter.programs[0];
    assert.ok(program !== undefined);
    const sent = mock.method(program.input, "write");
    const second = channel.callAsync("hang", {}, MacScriptFixture.openSignal());
    await Promise.resolve();
    mock.timers.tick(LONG_STEP_MS);
    program.errors.emit("data", "mac-start:en");
    program.errors.emit("data", "try\n");
    mock.timers.tick(10_000);
    program.errors.emit("data", "mac-start:frameworks\n");
    mock.timers.tick(10_000);
    program.errors.emit("data", "mac-start:appKit\n");
    mock.timers.tick(10_000);
    assert.equal(sent.mock.callCount(), 0);
    const ready = { ready: true, entry: start + 40_100, frameworks: start + 50_100, appKit: start + 60_100 };
    program.output.emit("data", JSON.stringify(ready) + "\n");
    assert.deepEqual(starter.written, ["The macOS input process took 70100 ms to get ready. Spawn 100 ms, JXA 40000 ms, frameworks 10000 ms, AppKit 10000 ms, ready 10000 ms."]);
    await Promise.resolve();
    assert.equal(sent.mock.callCount(), 2);
    sent.mock.restore();
    assert.equal(starter.requests.length, 1);
    mock.timers.tick(TIMEOUT_MS - 1);
    program.output.emit("data", '{"id":1,"result":true}\n');
    assert.equal(await first, true);
    const timedOut = assert.rejects(second, { method: "hang", timeoutMs: TIMEOUT_MS });
    mock.timers.tick(1);
    await timedOut;
    await starter.endAsync();
  });

  it("ends the process when a call isn't answered in time, failing every waiting call, and starts a new one at the next call", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    const expected = "The macOS input process didn't answer hang within 10000 ms, so it was ended. It had started 10000 ms earlier, was ready 10000 ms earlier and had begun hang 1 ms earlier.";
    const hangs = Promise.all([channel.callAsync("hang", {}, MacScriptFixture.openSignal()), channel.callAsync("hang", {}, MacScriptFixture.openSignal())].map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptTimedOutException, expected)));
    let settled = false;
    const settle = (): void => {
      settled = true;
    };
    void hangs.then(settle, settle);

    mock.timers.tick(TIMEOUT_MS - 1);
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.deepEqual([settled, starter.requests.length], [false, 1], "The calls ended before their limit.");
    mock.timers.tick(1);
    await hangs;
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  it("cancels a warmup that never spawns and lets a new process answer", async () => {
    const starter = new MacScriptFixture();
    starter.holdSpawn = true;
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    channel.warmUp();
    await channel.closeAsync();
    assert.equal(starter.requests[0]?.signal?.aborted, true);
    starter.holdSpawn = false;
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    mock.timers.tick(DEADLINE_MS);
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.equal(starter.requests.length, 2);
    await channel.closeAsync();
  });

  it("ends a spawn that hung for a call's whole deadline, and starts a new process at the next call", async () => {
    const starter = new MacScriptFixture();
    starter.holdSpawn = true;
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    const deadline = new AbortController();
    const echo = channel.callAsync("echo", {}, deadline.signal);
    const waiting = channel.callAsync("hang", {}, MacScriptFixture.openSignal());
    const facts = "Its step was process launch. No process was reported. Timings: process launch 30000 ms.";
    const ended = MacScriptFixture.assertEndedAsync(waiting, MacScriptTimedOutException, `The macOS input process stopped at one step of its start while hang waited 30000 ms, so it was ended. ${facts}`);

    mock.timers.tick(DEADLINE_MS);
    deadline.abort(ToolAbortReason.DeadlineReached);

    await assert.rejects(echo, MacScriptStartingException);
    await assert.rejects(echo, { method: "echo", message: `The macOS input process was still starting when the wait of echo ended, so it wasn't sent. ${facts}` });
    await ended;
    await assert.rejects(waiting, { method: "hang", timeoutMs: DEADLINE_MS });
    assert.equal(starter.requests[0]?.signal?.aborted, true);
    starter.holdSpawn = false;
    assert.deepEqual(await channel.callAsync("echo", {}, MacScriptFixture.openSignal()), ECHOED);
    assert.equal(starter.requests.length, 2);
    await channel.closeAsync();
  });

  it("ends only the calls that were cancelled during the start, never sends them, and answers the others once it is ready", async () => {
    const starter = new MacScriptFixture();
    const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
    const cancelled = [ToolAbortReason.Stopped, ToolAbortReason.Cancelled].map(reason => ({ reason, controller: new AbortController() }));
    const first = channel.callAsync("listApps", {}, MacScriptFixture.openSignal());
    const clicks = cancelled.map(t => channel.callAsync("click", {}, t.controller.signal));
    const last = channel.callAsync("listDisplays", {}, MacScriptFixture.openSignal());
    const program = await starter.startedAsync();
    const sent = mock.method(program.input, "write");

    mock.timers.tick(LONG_STEP_MS);
    for (const { controller, reason } of cancelled)
      controller.abort(reason);
    await Promise.all(clicks.map(async t => await assert.rejects(t, MacScriptStartingException)));
    assert.deepEqual([program.hasExited, starter.written], [false, []]);
    program.output.emit("data", "{\"ready\":true}\n");
    await Promise.resolve();

    assert.deepEqual(sent.mock.calls.map(t => MacScriptFixture.methodOf(t.arguments[0])), ["listApps", "listDisplays"]);
    sent.mock.restore();
    program.output.emit("data", "{\"id\":1,\"result\":1}\n{\"id\":4,\"result\":4}\n");
    assert.deepEqual([await first, await last], [1, 4]);
    assert.equal(starter.requests.length, 1);
    await channel.closeAsync();
  });

  it("ends only the wait of a call whose deadline comes while the start goes on, or before its step is old enough to count as stopped", async () => {
    const starter = new MacScriptFixture();
    const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
    const [early, late] = [new AbortController(), new AbortController()];
    const short = channel.callAsync("listApps", {}, early.signal);
    const long = channel.callAsync("listApps", {}, late.signal);
    const other = channel.callAsync("listDisplays", {}, MacScriptFixture.openSignal());
    const program = await starter.startedAsync();

    program.errors.emit("data", "mac-start:entry\n");
    const during = new AbortController();
    const young = channel.callAsync("listApps", {}, during.signal);
    mock.timers.tick(TIMEOUT_MS - 1);
    early.abort(ToolAbortReason.DeadlineReached);
    during.abort(ToolAbortReason.DeadlineReached);
    await assert.rejects(short, MacScriptStartingException);
    await assert.rejects(young, MacScriptStartingException);
    program.errors.emit("data", "mac-start:frameworks\n");
    mock.timers.tick(TIMEOUT_MS - 1);
    late.abort(ToolAbortReason.DeadlineReached);
    await assert.rejects(long, (error: unknown) => error instanceof MacScriptStartingException && error.progress.step === "AppKit initialization");
    assert.deepEqual([program.hasExited, starter.written], [false, []]);

    program.output.emit("data", "{\"ready\":true}\n{\"id\":3,\"result\":3}\n");
    assert.equal(await other, 3);
    assert.equal(starter.requests.length, 1);
    await channel.closeAsync();
  });

  it("ends a start that stops at a later step when the deadline of the call that started the process passes, and starts a new process at the next call", async () => {
    const starter = new MacScriptFixture();
    const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
    const deadline = new AbortController();
    const call = channel.callAsync("listApps", {}, deadline.signal);
    const waiting = channel.callAsync("listDisplays", {}, MacScriptFixture.openSignal());
    const ended = MacScriptFixture.assertEndedAsync(waiting, MacScriptTimedOutException, "The macOS input process stopped at one step of its start while listDisplays waited 30000 ms, so it was ended. "
      + "Its step was framework imports. The process was still running. Timings: process launch 0 ms, macOS startup before script entry 730 ms, framework imports 29270 ms.");
    const program = await starter.startedAsync();
    mock.timers.tick(730);
    program.errors.emit("data", "mac-start:entry\n");
    mock.timers.tick(DEADLINE_MS - 730);

    deadline.abort(ToolAbortReason.DeadlineReached);

    await assert.rejects(call, MacScriptStartingException);
    await ended;
    await program.exited;
    const next = channel.callAsync("listApps", {}, MacScriptFixture.openSignal());
    const closed = assert.rejects(next, MacScriptClosedException);
    await channel.closeAsync();
    await closed;
    assert.equal(starter.requests.length, 2);
  });

  it("leaves a call it has sent to its answer when the call is cancelled, and starts nothing for one cancelled before", async () => {
    const starter = new MacScriptFixture();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    await assert.rejects(channel.callAsync("echo", {}, AbortSignal.abort()), { name: "AbortError" });
    assert.equal(starter.requests.length, 0);
    await channel.callAsync("echo", {}, MacScriptFixture.openSignal());
    const controller = new AbortController();

    const sent = channel.callAsync("echo", {}, controller.signal);
    controller.abort(ToolAbortReason.Cancelled);

    assert.deepEqual(await sent, ECHOED);
    await channel.closeAsync();
  });

  for (const isHeld of [false, true])
    it(`fails every waiting call with the exit code and the error output of a process that ends during its start${isHeld ? ", also while something holds its output open" : ""}, and starts a new one at the next call`, async () => {
      const starter = new MacScriptFixture();
      const held = isHeld ? new PassThrough() : null;
      starter.heldOutput = held;
      const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stderr.write('mac-start:entry\\nno framework\\n', () => process.exit(5))"], TIMEOUT_MS);
      const calls = ["listApps", "listDisplays"].map(t => channel.callAsync(t, {}, MacScriptFixture.openSignal()));
      const ended = Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptExitedException, "The macOS input process ended (5): no framework")));
      try {
        const program = await starter.startedAsync();
        const read = finished(program.errors);
        await program.exited;
        await read;
        if (isHeld)
          mock.timers.tick(EXIT_READ_MS);
        await ended;
        assert.deepEqual(starter.written, []);
      } finally {
        held?.end();
      }
      starter.heldOutput = null;
      const next = channel.callAsync("echo", {}, MacScriptFixture.openSignal());
      const closed = assert.rejects(next, MacScriptClosedException);
      await channel.closeAsync();
      await closed;
      assert.equal(starter.requests.length, 2);
    });

  const built = fs.readFileSync(MacBackend.scriptFile, "utf8");
  const markers = built.match(/mac-start:\w+/gu) ?? [];
  it("keeps the built script's markers in the order the process accepts", () => {
    assert.deepEqual(markers, ["mac-start:entry", "mac-start:frameworks", "mac-start:appKit"]);
    assert.deepEqual([...built.matchAll(/console\.log\(Resources\.(\w+Marker)\)/gu)].map(t => t[1]), ["entryMarker", "frameworksMarker", "appKitMarker"]);
  });

  const phases = ["macOS startup before script entry", "framework imports", "AppKit initialization", "ready signal"];
  for (const [index, phase] of phases.entries()) {
    for (const closing of [false, true]) {
      it(`${closing ? "closes" : "ends a start stopped"} during ${phase} and leaves no child`, async () => {
        const starter = new MacScriptFixture();
        const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
        const warm = channel.callAsync("listDisplays", {}, MacScriptFixture.openSignal());
        mock.timers.tick(1000);
        const program = await starter.startedAsync();
        for (const marker of markers.slice(0, index)) {
          mock.timers.tick(2000);
          program.errors.emit("data", `${marker}\n`);
        }
        const deadline = new AbortController();
        const call = channel.callAsync("listApps", {}, deadline.signal);
        const times = ["process launch 1000 ms", ...phases.slice(0, index).map(t => `${t} 2000 ms`), `${phase} 30000 ms`];
        const facts = `Its step was ${phase}. The process was still running. Timings: ${times.join(", ")}.`;
        const message = `The macOS input process stopped at one step of its start while listApps waited 30000 ms, so it was ended. ${facts}`;
        const rejected = Promise.all([assert.rejects(call, closing ? MacScriptClosedException : MacScriptStartingException), assert.rejects(warm, closing ? MacScriptClosedException : MacScriptTimedOutException)]);
        mock.timers.tick(DEADLINE_MS);
        program.errors.emit("data", "other output\nmac-start:unknown\n");
        for (const marker of markers.filter((_, i) => i !== index))
          program.errors.emit("data", `${marker}\n`);
        assert.equal(program.hasExited, false);
        assert.deepEqual(starter.written, []);
        if (!closing)
          deadline.abort(ToolAbortReason.DeadlineReached);
        await channel.closeAsync();
        await rejected;
        assert.equal(program.hasExited, true);
        assert.deepEqual(starter.written, closing ? [] : [message]);
      });
    }
  }
});
