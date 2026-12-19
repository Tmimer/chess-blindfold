// The offline speech model (Vosk, Kaldi compiled to WebAssembly) for browsers without their own
// recogniser, e.g. Firefox. The library (~6 MB) is loaded on demand; the English model (41 MB)
// is downloaded once, unpacked in a worker and kept in IndexedDB ("/vosk"), so voice then works
// with no network at all. One model is shared by every recogniser.

import type { Model } from 'vosk-browser';

export const VOSK_MODEL_PATH = 'models/vosk-model-small-en-us-0.15.tar.gz';
export const VOSK_MODEL_MB = 41;
const INSTALLED_KEY = 'voskModelInstalled';
/** Emscripten's IndexedDB file system is named after its mount point. */
const VOSK_IDB_NAME = '/vosk';

export type VoskStatus = 'absent' | 'downloading' | 'loading' | 'ready' | 'error';

interface VoskState {
  status: VoskStatus;
  error: string | null;
}

// 'absent' = not in memory; voskInstalled() says whether it is downloaded.
let state: VoskState = { status: 'absent', error: null };
const listeners = new Set<() => void>();
let modelPromise: Promise<Model> | null = null;
let model: Model | null = null;
let loadGen = 0;

function setState(next: VoskState) {
  state = next;
  for (const l of [...listeners]) l();
}

function installedFlag(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

/** True when the browser can run the offline recogniser (WebAssembly, workers, microphone, Web Audio). */
export function offlineVoiceCapable(): boolean {
  const g = globalThis as {
    WebAssembly?: unknown;
    Worker?: unknown;
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
    navigator?: { mediaDevices?: { getUserMedia?: unknown } };
  };
  return (
    typeof g.WebAssembly === 'object' &&
    typeof g.Worker === 'function' &&
    (typeof g.AudioContext === 'function' || typeof g.webkitAudioContext === 'function') &&
    typeof g.navigator?.mediaDevices?.getUserMedia === 'function'
  );
}

/** The model was downloaded in this browser before (it may still need a few seconds to load). */
export function voskInstalled(): boolean {
  return installedFlag();
}

export function getVoskState(): VoskState {
  return state;
}

export function subscribeVosk(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function modelUrl(): string {
  return new URL(VOSK_MODEL_PATH, document.baseURI).href;
}

/**
 * Load the model: download and unpack it the first time, read it from IndexedDB after that.
 * Concurrent callers share one promise; a failure clears it so the next call retries.
 */
export function loadVoskModel(): Promise<Model> {
  if (modelPromise) return modelPromise;
  const gen = loadGen;
  setState({ status: installedFlag() ? 'loading' : 'downloading', error: null });
  modelPromise = (async () => {
    const { Model } = await import('vosk-browser');
    // vosk-browser's createModel() never settles when loading fails, so listen for both events.
    const m = new Model(modelUrl(), 0);
    try {
      await new Promise<void>((resolve, reject) => {
        m.on('load', (msg) => (msg.event === 'load' && msg.result ? resolve() : reject(new Error('The voice model did not load.'))));
        m.on('error', (msg) => reject(new Error(msg.event === 'error' ? msg.error : 'Voice model error.')));
      });
    } catch (err) {
      m.terminate();
      throw err;
    }
    if (gen !== loadGen) {
      m.terminate();
      throw new Error('Voice model removed.');
    }
    try {
      localStorage.setItem(INSTALLED_KEY, '1');
    } catch {
      // private mode: the model still works for this visit
    }
    model = m;
    setState({ status: 'ready', error: null });
    return m;
  })().catch((err: unknown) => {
    if (gen === loadGen) {
      modelPromise = null;
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const message = offline && !installedFlag()
        ? 'You are offline. Connect once to download offline voice.'
        : err instanceof Error && err.message
          ? err.message
          : 'Could not load offline voice.';
      setState({ status: 'error', error: message });
    }
    throw err;
  });
  return modelPromise;
}

/** Delete the downloaded model from this browser. */
export async function removeVoskModel(): Promise<void> {
  loadGen++;
  model?.terminate();
  model = null;
  modelPromise = null;
  try {
    localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // ignore
  }
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(VOSK_IDB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
  setState({ status: 'absent', error: null });
}
