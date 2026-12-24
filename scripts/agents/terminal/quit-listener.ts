export const QUIT_KEY = "q";
export const INTERRUPT_KEY = "\u0003";
export const QUIT_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

export interface KeyInput {
  readonly isTTY: boolean;
  setRawMode(enabled: boolean): void;
  setEncoding(encoding: "utf8"): void;
  on(event: "data", listener: (chunk: string) => void): void;
  off(event: "data", listener: (chunk: string) => void): void;
  resume(): void;
  pause(): void;
}

export type QuitSignal = (typeof QUIT_SIGNALS)[number];

export interface SignalSource {
  on(signal: QuitSignal, listener: () => void): void;
  off(signal: QuitSignal, listener: () => void): void;
}

export interface QuitListener {
  readonly quitRequested: Promise<void>;
  dispose(): void;
}

export function listenForQuit(keys: KeyInput, signals: SignalSource): QuitListener {
  const quitRequest = Promise.withResolvers<void>();
  const requestQuit = () => quitRequest.resolve();
  const handleKeyData = (chunk: string) => {
    if (chunk === QUIT_KEY || chunk === INTERRUPT_KEY) requestQuit();
  };
  if (keys.isTTY) keys.setRawMode(true);
  keys.setEncoding("utf8");
  keys.on("data", handleKeyData);
  keys.resume();
  for (const signal of QUIT_SIGNALS) signals.on(signal, requestQuit);
  return {
    quitRequested: quitRequest.promise,
    dispose() {
      if (keys.isTTY) keys.setRawMode(false);
      keys.off("data", handleKeyData);
      keys.pause();
      for (const signal of QUIT_SIGNALS) signals.off(signal, requestQuit);
    },
  };
}
