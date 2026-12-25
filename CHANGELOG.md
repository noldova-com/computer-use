# Changelog

**Scope:** What each published version of computer use's packages holds, newest first.

Each version's section is written by the pull request that changes the version, from the pull requests merged since the previous version; other pull requests don't edit this file.

## 0.0.11

- **Who published an app:** when an agent asks to control an app, the request names the publisher from a signature the system confirms, or the store it came from (#305).
- **Password managers:** password managers and authenticator apps that show one-time codes can never be allowed. The list can't be complete (#307).

## 0.0.10

- On-screen keyboards, and well-known clipboard managers, launchers, text expanders and automation tools, can never be allowed, also when they were allowed before. The list can't be complete (#299).
- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.77 <0.1.0`, up from `>=0.0.76`, and `module.json` names `>=0.0.77 <0.1.0` as its `noldovaDesktop` range (#298).

## 0.0.9

- In a terminal or code editor an agent clicks only with the left button. A right or middle click there is refused with a clear message, and nothing is sent (#289).
- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.76 <0.1.0`, up from `>=0.0.71`, and `module.json` names `>=0.0.76 <0.1.0` as its `noldovaDesktop` range (#274, #278, #282, #286).
- The window package is built with the UI kit, `@noldova/ui.components.angular`, at 0.0.120, up from 0.0.114 (#272, #276, #280, #288, #292).

## 0.0.8

- On a slow or busy Mac, a request to control an app no longer fails while the macOS input process starts: a call waits as long as the start goes on, up to its own deadline, so the approval card comes later instead of not at all (#258).
  A start that stays at one step for at least 10 seconds when a call's deadline passes is ended, the failure names the step, and the next call starts a new process.
  A process that ends during its start fails the waiting calls at once, with its exit code and its last error line.
- On macOS, stopping the watch for the person's input counts as done when the process that ran it has ended, so one such failure no longer refuses all input until the module is switched off and on (#258).
- `IMacScriptChannel.callAsync` takes the call's signal as its third parameter, and `MacScriptStartingException` and `MacStartupProgress` are new in the macOS entry (#258).
- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.71 <0.1.0`, up from `>=0.0.66`, and `module.json` names `>=0.0.71 <0.1.0` as its `noldovaDesktop` range (#251, #255, #260, #266).
- The window package is built with the UI kit, `@noldova/ui.components.angular`, at 0.0.114, up from 0.0.104 (#245, #249, #257, #262, #264, #268).

## 0.0.7

- On macOS, the input process gets 15 seconds for each startup phase. Only progress to a new phase resets the timer. If startup stalls, the error names the phase, reports earlier timings and says whether the process was still running. Closing the module waits for the process to stop (#235).
- The module and its packages now require Noldova Desktop `>=0.0.66 <0.1.0`, up from 0.0.55 (#216, #220, #228, #233, #237, #241).
- The window package now takes optional `@angular/core` at `>=22.3.4 <23.0.0`, up from 22.3.3. It is built with `@noldova/ui.components.angular` 0.0.104, up from 0.0.88 (#206, #208, #210, #212, #220, #233, #241).
- The macOS end-to-end test presses Control+Shift+Period to stop control (#224). The test app updates Angular build tools to 22.3.2 with Vite 8.3.8 and overrides tar, minimatch and semver to pick up fixes (#214, #225, #230).

## 0.0.6

- On macOS, the module starts the input process during activation. Startup has its own 15-second limit, so a slow start no longer uses up the first request's 10 seconds (#202).
- When startup takes more than a second, the log shows how long each phase took. Custom implementations of `IMacScriptChannel` must now provide `warmUp()` (#202).
- The window package is built with `@noldova/ui.components.angular` 0.0.88, up from 0.0.86 (#200).

## 0.0.5

- On macOS, listing the apps no longer takes one long call: the list gives the apps' paths, and each call describes at most 16 of them.
  On a slow or overloaded Mac, that one call could run past its 10 seconds, so a request to control an app failed (#196).
- When a macOS call times out, the message says how far it got, such as "It had started 9000 ms earlier and wasn't ready.", and `MacScriptTimedOutException` has the same facts in its new `progress` (#196).
- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.55 <0.1.0`, up from `>=0.0.44`, and `module.json` names `>=0.0.55 <0.1.0` as its `noldovaDesktop` range (the desktop pin pull requests from #165 to #188).
- The packages are built with Noldova Desktop's packages at 0.0.55, up from 0.0.44, and the window package with the UI kit, `@noldova/ui.components.angular`, at 0.0.86, up from 0.0.74 (#166 to #192).

## 0.0.4

- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.44 <0.1.0`, up from `>=0.0.17`, and `module.json` names `>=0.0.44 <0.1.0` as its `noldovaDesktop` range (the desktop pin pull requests from #92 to #159).
- They take context's `@noldova/context.exceptions` and `@noldova/context.json` at `>=0.0.20 <0.1.0`, up from `>=0.0.12` (#128, #132), and the window package's optional `@angular/core` at `>=22.3.3 <23.0.0`, up from `>=22.3.0`.
- `@noldova/computer-use.window` depends on Noldova Desktop's packages at 0.0.44 and on the UI kit, `@noldova/ui.components.angular`, at 0.0.74, up from 0.0.33 (#100, #135, #139, #159).
- Nothing else in the packages changed since 0.0.3.

## 0.0.3

- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.17 <0.1.0`, context's `@noldova/context.exceptions` and `@noldova/context.json` at `>=0.0.12 <0.1.0`, and the window package's optional `@angular/core` at `>=22.3.0 <23.0.0`; `module.json` names `>=0.0.17 <0.1.0` as its `noldovaDesktop` range.
- Each session of a conversation uses only the apps it asked for itself: the screenshot mask, window reads, input and `computer_list_apps` no longer let one session use an app another session of the conversation was granted.
- An app's grant stays while any session that asked for it still runs, rather than ending with whichever of those sessions asked last.
- Control stays while any session of the conversation that acted on the screen remains, so an earlier session's work isn't cut off when a later one ends.
- On Windows:
  - the person's pointer input counts from the input monitor's start;
  - a long key or type batch no longer stops control as the person's input when nobody touches anything;
  - text typed with an Enter or Tab releases that key when Windows inserts only part of the batch;
  - input reaches an app under a path with a letter Windows folds differently, such as "İ", and that app shows its name and icon; an app's identity now lowercases only A to Z, so an app under a path with another capital letter, such as "Ö" or "Σ", no longer matches the grant remembered for it and is asked for once more;
  - a window read keeps the first 15 of the window's popups rather than none, ends at its limit with its time counted after UI Automation's start, loads UI Automation's lookup libraries as its start ends, and reports a time-out, rather than a missing window or control, when UI Automation or another process's controls run out of time.
- On macOS:
  - a drag releases its mouse button and modifiers however it ends;
  - the person's input is reported when the input process ends during a watch.

## 0.0.2

- The packages are the same as 0.0.1's but for their version: no pull request since 0.0.1 changed them.
  0.0.2 is the first version published through npm's trusted publishing, since 0.0.1 had to use a one-time token, and #2 took that token out.

## 0.0.1

- The first version of `@noldova/computer-use`, `@noldova/computer-use.protocol`, `@noldova/computer-use.runtime` and `@noldova/computer-use.window`, under the MIT License.
  The four packages move together.
- `@noldova/computer-use` holds `module.json` and `settings.json`, and exports `./runtime` and `./window`, which give Noldova Desktop the runtime part and the window part.
  `module.json` names Windows and macOS as its platforms, so on Linux Noldova Desktop shows the module as unavailable and never activates it, and names `>=0.0.1 <0.1.0` as its `noldovaDesktop` range.
  Its two settings are "Computer use (preview)", `computer-use.enabled`, off by default, and "Show a border while an agent uses the computer", `computer-use.showBorder`, on by default.
- The runtime part gives an agent 13 tools to see the screen and use the pointer and keyboard: `computer_list_apps`, `computer_request_apps`, `computer_list_displays`, `computer_screenshot`, `computer_zoom`, `computer_read_window`, `computer_click`, `computer_scroll`, `computer_move`, `computer_drag`, `computer_type`, `computer_key` and `computer_batch`.
  Each has a risk level, and the module asks the app for the person's permission for each conversation and each app before it acts; a screenshot masks every app the session isn't granted.
- While a tool sends input, the person's own pointer input, on Windows a key press into a window that isn't the app's own, or an input monitor that stops answering stops control and ends the agent's call; the window part's status bar item shows while a session controls the screen, and its click stops control.
- `@noldova/computer-use.runtime` exports `RuntimePart`, the backend interfaces and the models they exchange, and `./windows` and `./macos`, the operating-system backends' own APIs.
  On Windows it ships its addon built for x64 and arm64; on macOS it needs no native code, and the person gives Screen Recording and Accessibility to the app that runs it.
- `@noldova/computer-use.protocol` holds what the runtime and window parts exchange: `SessionStatus`, `ControlState`, `StatusReadRequest`, `StopRequest` and `BorderColorSetRequest`, with `ProtocolException` as the base of its exceptions.
- `@noldova/computer-use.window` exports `ComputerUseWindowPart`, which takes no arguments and builds its command and status bar item with Noldova Desktop's own window classes.
- The packages take Noldova Desktop's `@noldova/desktop.*` at `>=0.0.1 <0.1.0` and context's `@noldova/context.exceptions` and `@noldova/context.json` at `>=0.0.7 <0.1.0` as peers; the window package's `@noldova/desktop.window` and `@angular/core` peers are optional.
