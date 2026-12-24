import type { KeyInput, QuitSignal, SignalSource } from "./quit-listener.ts";
import type { TerminalStream } from "./terminal-output.ts";

export interface RecordingTerminalStream extends TerminalStream {
  readonly writes: readonly string[];
  resize(columns: number): void;
}

export function createRecordingStream(input: {
  readonly isTTY: boolean;
  readonly columns: number;
}): RecordingTerminalStream {
  const writes: string[] = [];
  let columns = input.columns;
  return {
    isTTY: input.isTTY,
    get columns() {
      return columns;
    },
    writes,
    write(text: string): void {
      writes.push(text);
    },
    resize(nextColumns: number): void {
      columns = nextColumns;
    },
  };
}

export interface FakeKeyInput extends KeyInput {
  readonly rawModeCalls: readonly boolean[];
  attachedListenerCount(): number;
  pressKey(chunk: string): void;
}

export interface FakeSignalSource extends SignalSource {
  attachedListenerCount(): number;
  sendSignal(signal: QuitSignal): void;
}

export function createFakeKeyInput(isTTY: boolean): FakeKeyInput {
  const listeners = new Set<(chunk: string) => void>();
  const rawModeCalls: boolean[] = [];
  return {
    isTTY,
    rawModeCalls,
    setRawMode(enabled: boolean) {
      rawModeCalls.push(enabled);
    },
    setEncoding() {},
    on(_event: "data", listener: (chunk: string) => void) {
      listeners.add(listener);
    },
    off(_event: "data", listener: (chunk: string) => void) {
      listeners.delete(listener);
    },
    resume() {},
    pause() {},
    attachedListenerCount: () => listeners.size,
    pressKey(chunk: string) {
      for (const listener of listeners) listener(chunk);
    },
  };
}

export function createFakeSignalSource(): FakeSignalSource {
  const attachments = new Set<{ readonly signal: QuitSignal; readonly listener: () => void }>();
  return {
    on(signal: QuitSignal, listener: () => void) {
      attachments.add({ signal, listener });
    },
    off(signal: QuitSignal, listener: () => void) {
      for (const attachment of attachments) {
        if (attachment.signal === signal && attachment.listener === listener) attachments.delete(attachment);
      }
    },
    attachedListenerCount: () => attachments.size,
    sendSignal(signal: QuitSignal) {
      for (const attachment of attachments) {
        if (attachment.signal === signal) attachment.listener();
      }
    },
  };
}
