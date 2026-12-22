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
import { after, before, describe, it, mock } from "node:test";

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
  MacScriptTimedOutException
} from "@noldova/computer-use.runtime/macos";
import { type OwnedProcess, ProcessStartFailedException } from "@noldova/desktop.runtime";

import { ProgramStarterDouble } from "../doubles/program-starter-double.fixture.ts";
import { MacScriptFixture } from "./mac-script.fixture.ts";

const script = MacScriptFixture.script;
const TIMEOUT_MS = MacScriptFixture.timeoutMs;
const STARTUP_MS = 15_000;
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

    assert.deepEqual(await channel.callAsync("echo", parameters), { parameters, isAscii: true });
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
  });

  it("answers calls that wait together, each with its own result", async () => {
    const results = await Promise.all([1, 2, 3].map(t => channel.callAsync("echo", { t })));

    assert.deepEqual(results, [1, 2, 3].map(t => ({ parameters: { t }, isAscii: true })));
  });

  it("answers no value for an answer without a result, as a method that returns nothing gives, and null for a null result", async () => {
    assert.deepEqual([await channel.callAsync("empty", {}), await channel.callAsync("none", {})], [undefined, null]);
  });

  it("fails the call with the error the process answers, and keeps the process", async () => {
    await assert.rejects(channel.callAsync("fail", {}), MacScriptFailedException);
    await assert.rejects(channel.callAsync("fail", {}), { method: "fail", scriptMessage: "The method failed." });
    assert.deepEqual(await channel.callAsync("echo", { t: 1 }), { parameters: { t: 1 }, isAscii: true });
    assert.equal(starter.requests.length, 1);
  });
});

describe("MacScriptProcess", { concurrency: true }, () => {
  for (const [method, line] of [["garbage", "not json"], ["null", "null"], ["number", "42"], ["stranger", "{\"id\":1002,\"result\":1}"], ["badError", "{\"id\":2,\"error\":5}"]] as const)
    it(`ends the process when it answers a line it can't match (${method}), and starts a new one at the next call`, () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
      const expected = `The macOS input process answered a line of ${line.length} characters that the module can't read.`;
      const calls = [channel.callAsync("hang", {}), channel.callAsync(method, {})];

      await Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptLineUnreadableException, expected)));
      await Promise.all(calls.map(async t => await assert.rejects(t, { length: line.length })));
      assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
      assert.equal(starter.requests.length, 2);
    }));

  it("reads an answer line of the longest length it reads", () => MacScriptFixture.withProcessAsync(async channel => {
    const result = await channel.callAsync("long", { length: MAX_LINE_LENGTH });

    assert.equal(typeof result === "string" ? result.length : null, MAX_LINE_LENGTH - JSON.stringify({ id: 1, result: "" }).length);
  }));

  it("ends the process once an answer sent in chunks with no line break passes the longest line it reads, without waiting for the break", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    const calls = [channel.callAsync("hang", {}), channel.callAsync("endless", { length: MAX_LINE_LENGTH })];

    await Promise.all(calls.map(async t => await assert.rejects(t, MacScriptLineUnreadableException)));
    await Promise.all(calls.map(async t => await assert.rejects(t, (error: unknown) =>
      error instanceof MacScriptLineUnreadableException && error.length > MAX_LINE_LENGTH && error.length <= MAX_LINE_LENGTH + 64 * 1024)));
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  it("ends the process at once when it answers a line longer than it reads, naming only the length", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    const calls = [channel.callAsync("hang", {}), channel.callAsync("long", { length: MAX_LINE_LENGTH + 1 })];

    await Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptLineUnreadableException,
      `The macOS input process answered a line of ${MAX_LINE_LENGTH + 1} characters that the module can't read.`)));
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  it("fails the waiting calls with the exit code when the process ends", () => MacScriptFixture.withProcessAsync(async channel => {
    const calls = [channel.callAsync("hang", {}), channel.callAsync("exit", {})];

    await Promise.all(calls.map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptExitedException, "The macOS input process ended (3).")));
    await Promise.all(calls.map(async t => await assert.rejects(t, (error: unknown) => error instanceof MacScriptExitedException && error.exit.code === 3 && error.exit.signal === null && error.lastError === "")));
  }));

  it("names the last line the process wrote to its errors when it ends", () => MacScriptFixture.withProcessAsync(async channel => {
    await MacScriptFixture.assertEndedAsync(channel.callAsync("exitWithError", {}), MacScriptExitedException, "The macOS input process ended (4): last line");
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
  }));

  it("keeps only the first 4,096 characters of the last line the process wrote to its errors, one with no line break included", () => MacScriptFixture.withProcessAsync(async channel => {
    const kept = "x".repeat(4096);
    const ended = channel.callAsync("exitWithLongError", { length: 100_000 });

    await MacScriptFixture.assertEndedAsync(ended, MacScriptExitedException, `The macOS input process ended (4): ${kept}`);
    await assert.rejects(ended, (error: unknown) => error instanceof MacScriptExitedException && error.lastError === kept);
  }));

  it("answers a last line the process writes with no line break before it ends", () => MacScriptFixture.withProcessAsync(async (channel, starter) => {
    assert.equal(await channel.callAsync("unterminated", {}), "last");
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    assert.equal(starter.requests.length, 2);
  }));

  for (const [name, streamOf] of [["errors", (t: OwnedProcess) => t.errors], ["answers", (t: OwnedProcess) => t.output]] as const)
    it(`fails the waiting calls with the stream's error when the process's ${name} can't be read, and starts a new process at the next call`, async () => {
      const starter = new ProgramStarterDouble();
      const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
      await channel.callAsync("echo", {});
      const failure = new Error("The pipe broke.");
      const waiting = channel.callAsync("hang", {});
      const program = starter.programs[0];
      assert.ok(program !== undefined);

      streamOf(program).emit("error", failure);
      await MacScriptFixture.assertEndedAsync(waiting, MacScriptOutputFailedException, "The macOS input process's answers or errors couldn't be read: Error: The pipe broke.");
      await assert.rejects(waiting, { cause: failure });
      assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
      await channel.closeAsync();
      await starter.endAsync();
    });

  it("fails the call when the program can't start", async () => {
    const channel = new MacScriptProcess(new ProgramStarterDouble(), path.join(tmpdir(), `missing-${randomUUID()}`), [], TIMEOUT_MS);

    await MacScriptFixture.assertEndedAsync(channel.callAsync("echo", {}), MacScriptStartFailedException, /^The macOS input process couldn't be started: /u);
    await channel.closeAsync();
  });

  it("starts its program through the context, in the temporary folder, once for the calls it answers", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);

    await channel.callAsync("echo", {});
    await channel.callAsync("echo", {});
    await channel.closeAsync();

    assert.deepEqual(starter.requests.map(t => [t.program, t.arguments, t.workingFolder]), [[process.execPath, [script], tmpdir()]]);
  });

  it("fails the call when the context refuses to start the program, or as closed when it closes while the program starts", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    const refusal = new ProcessStartFailedException(process.execPath);
    starter.failure = refusal;
    const refused = channel.callAsync("echo", {});

    await MacScriptFixture.assertEndedAsync(refused, MacScriptStartFailedException, `The macOS input process couldn't be started: ${String(refusal)}`);
    await assert.rejects(refused, { cause: refusal });
    starter.failure = new ProcessStartFailedException(process.execPath);
    const call = MacScriptFixture.assertEndedAsync(channel.callAsync("echo", {}), MacScriptClosedException, "The macOS input process was closed.");
    await channel.closeAsync();
    await call;
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    await channel.closeAsync();
  });

  it("fails the waiting calls with the stream's error when a request can't be written, and starts a new process at the next call", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    await channel.callAsync("echo", {});
    const failure = new Error("The pipe has closed.");
    const waiting = channel.callAsync("hang", {});

    starter.programs[0]?.input.emit("error", failure);
    await MacScriptFixture.assertEndedAsync(waiting, MacScriptInputFailedException, "A request couldn't be written to the macOS input process: Error: The pipe has closed.");
    await assert.rejects(waiting, { cause: failure });
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    await channel.closeAsync();
    await starter.endAsync();
  });

  it("writes to the module's log a program that wouldn't stop, and still fails the waiting calls", async () => {
    const starter = new ProgramStarterDouble();
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    await channel.callAsync("echo", {});
    starter.stopFailure = new Error("The program wouldn't stop.");
    const written = starter.nextWriteAsync();
    const waiting = MacScriptFixture.assertEndedAsync(channel.callAsync("hang", {}), MacScriptClosedException, "The macOS input process was closed.");

    await channel.closeAsync();
    await waiting;
    assert.equal(await written, "The macOS input process couldn't be stopped: Error: The program wouldn't stop.");
    assert.equal(starter.written.length, 1);
  });

  it("fails the waiting calls when it closes, and closes again without a process", async () => {
    const channel = new MacScriptProcess(new ProgramStarterDouble(), process.execPath, [script], TIMEOUT_MS);
    await channel.closeAsync();
    const waiting = MacScriptFixture.assertEndedAsync(channel.callAsync("hang", {}), MacScriptClosedException, "The macOS input process was closed.");

    await channel.closeAsync();
    await waiting;
    await channel.closeAsync();
  });
});

describe("MacScriptProcess, on the test's clock", () => {
  it("gives calls waiting through a slow start their full time and logs the phases once", async () => {
    const starter = new MacScriptFixture();
    const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
    const start = Date.now();
    channel.warmUp();
    channel.warmUp();
    const first = channel.callAsync("echo", {});
    mock.timers.tick(100);
    await Promise.all(starter.starts);
    const program = starter.programs[0];
    assert.ok(program !== undefined);
    const sent = mock.method(program.input, "write");
    const second = channel.callAsync("hang", {});
    await Promise.resolve();
    mock.timers.tick(10_000);
    program.errors.emit("data", "mac-start:en");
    program.errors.emit("data", "try\n");
    mock.timers.tick(10_000);
    program.errors.emit("data", "mac-start:frameworks\n");
    mock.timers.tick(10_000);
    program.errors.emit("data", "mac-start:appKit\n");
    mock.timers.tick(10_000);
    assert.equal(sent.mock.callCount(), 0);
    const ready = { ready: true, entry: start + 10_100, frameworks: start + 20_100, appKit: start + 30_100 };
    program.output.emit("data", JSON.stringify(ready) + "\n");
    assert.deepEqual(starter.written, ["The macOS input process took 40100 ms to get ready. Spawn 100 ms, JXA 10000 ms, frameworks 10000 ms, AppKit 10000 ms, ready 10000 ms."]);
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
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    const expected = "The macOS input process didn't answer hang within 10000 ms, so it was ended. It had started 10000 ms earlier, was ready 10000 ms earlier and had begun hang 1 ms earlier.";
    const hangs = Promise.all([channel.callAsync("hang", {}), channel.callAsync("hang", {})].map(async t => await MacScriptFixture.assertEndedAsync(t, MacScriptTimedOutException, expected)));
    let settled = false;
    const settle = (): void => {
      settled = true;
    };
    void hangs.then(settle, settle);

    mock.timers.tick(TIMEOUT_MS - 1);
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    assert.deepEqual([settled, starter.requests.length], [false, 1], "The calls ended before their limit.");
    mock.timers.tick(1);
    await hangs;
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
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
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    mock.timers.tick(STARTUP_MS);
    assert.deepEqual(await channel.callAsync("echo", {}), ECHOED);
    assert.equal(starter.requests.length, 2);
    await channel.closeAsync();
  });

  it("ends a hung spawn at the startup deadline", async () => {
    const starter = new MacScriptFixture();
    starter.holdSpawn = true;
    const channel = new MacScriptProcess(starter, process.execPath, [script], TIMEOUT_MS);
    const echo = channel.callAsync("echo", {});
    const call = MacScriptFixture.assertEndedAsync(echo, MacScriptTimedOutException, "The macOS input process stalled during process launch (limit 15000 ms). No process was reported. Timings: process launch 15000 ms.");

    mock.timers.tick(STARTUP_MS);
    await call;
    await assert.rejects(echo, { method: "echo", timeoutMs: STARTUP_MS });
  });

  it("reports an exited helper when its output pipe remains open at the startup deadline", async () => {
    const starter = new MacScriptFixture();
    starter.heldOutput = new PassThrough();
    const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.exit(0)"], TIMEOUT_MS);
    const message = "The macOS input process stalled during macOS startup before script entry (limit 15000 ms). The process had exited. Timings: process launch 1000 ms, macOS startup before script entry 15000 ms.";
    const rejected = MacScriptFixture.assertEndedAsync(channel.callAsync("listApps", {}), MacScriptTimedOutException, message);
    try {
      mock.timers.tick(1000);
      const [program] = await Promise.all(starter.starts);
      assert.ok(program !== undefined);
      await program.exited;
      assert.equal(program.hasExited, true);
      mock.timers.tick(STARTUP_MS);
      await rejected;
      assert.deepEqual(starter.written, [message]);
    } finally {
      starter.heldOutput.end();
      await channel.closeAsync();
    }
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
      it(`${closing ? "closes" : "times out"} during ${phase} and leaves no child`, async () => {
        const starter = new MacScriptFixture();
        const channel = new MacScriptProcess(starter, process.execPath, ["-e", "process.stdin.resume()"], TIMEOUT_MS);
        const times = ["process launch 1000 ms", ...phases.slice(0, index).map(t => `${t} 2000 ms`), `${phase} 15000 ms`];
        const message = `The macOS input process stalled during ${phase} (limit 15000 ms). The process was still running. Timings: ${times.join(", ")}.`;
        const call = channel.callAsync("listApps", {});
        const rejected = closing ? assert.rejects(call, MacScriptClosedException) : MacScriptFixture.assertEndedAsync(call, MacScriptTimedOutException, message);
        mock.timers.tick(1000);
        await Promise.all(starter.starts);
        const program = starter.programs[0];
        assert.ok(program !== undefined);
        for (const marker of markers.slice(0, index)) {
          mock.timers.tick(2000);
          program.errors.emit("data", `${marker}\n`);
        }
        mock.timers.tick(STARTUP_MS - 1);
        program.errors.emit("data", "other output\nmac-start:unknown\n");
        for (const marker of markers.filter((_, i) => i !== index))
          program.errors.emit("data", `${marker}\n`);
        assert.equal(program.hasExited, false);
        assert.deepEqual(starter.written, []);
        if (!closing)
          mock.timers.tick(1);
        await channel.closeAsync();
        await rejected;
        assert.equal(program.hasExited, true);
        mock.timers.tick(STARTUP_MS);
        assert.deepEqual(starter.written, closing ? [] : [message]);
      });
    }
  }
});
