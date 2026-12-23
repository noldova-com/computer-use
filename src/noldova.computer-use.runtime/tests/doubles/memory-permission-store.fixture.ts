/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PermissionDecision, RememberedPermission } from "@noldova/desktop.runtime";

export class MemoryPermissionStore {
  private readonly allowing: Map<string, Promise<string | null>> = new Map();
  private readonly answers: Map<string, RememberedPermission> = new Map();
  private readonly denying: Map<string, Promise<string | null>> = new Map();
  private nextId: number = 1;

  public find(module: string, action: string, subject: string | null, scope: string): PermissionDecision | null {
    const question = MemoryPermissionStore.questionOf(module, action, subject, scope);

    return this.denying.has(question) ? PermissionDecision.DeniedAlways : this.answers.get(question)?.decision ?? null;
  }

  public findSaving(module: string, action: string, subject: string | null, scope: string): Promise<string | null> | null {
    return this.allowing.get(MemoryPermissionStore.questionOf(module, action, subject, scope)) ?? null;
  }

  public remember(module: string, action: string, subject: string | null, scope: string, decision: PermissionDecision): Promise<string | null> {
    const question = MemoryPermissionStore.questionOf(module, action, subject, scope);
    const answer = new RememberedPermission(`answer-${this.nextId++}`, module, action, subject, scope, decision, new Date());
    if (decision === PermissionDecision.AllowedAlways)
      return this.saveAsync(this.allowing, question, answer);
    this.answers.delete(question);

    return this.saveAsync(this.denying, question, answer);
  }

  public list(): readonly RememberedPermission[] {
    return [...this.answers.values()];
  }

  public forget(id: string): RememberedPermission | null {
    const [question, answer] = [...this.answers].find(t => t[1].id === id) ?? [];
    if (question === undefined || answer === undefined)
      return null;
    this.answers.delete(question);

    return answer;
  }

  public async savedAsync(): Promise<void> {
    await Promise.all(this.denying.values());
  }

  public end(): void {
    void this.savedAsync();
  }

  private saveAsync(saves: Map<string, Promise<string | null>>, question: string, answer: RememberedPermission): Promise<string | null> {
    const saving = Promise.resolve().then(() => {
      if (saves.get(question) === saving)
        saves.delete(question);
      this.answers.delete(question);
      this.answers.set(question, answer);

      return null;
    });
    saves.set(question, saving);

    return saving;
  }

  private static questionOf(module: string, action: string, subject: string | null, scope: string): string {
    return JSON.stringify([module, action, subject, scope]);
  }
}
