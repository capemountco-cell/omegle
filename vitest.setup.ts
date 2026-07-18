// jsdom polyfills for MediaStream / crypto used by services under test.
import { vi } from "vitest";

if (typeof globalThis.MediaStream === "undefined") {
  class FakeTrack {
    kind: string;
    id = Math.random().toString(36).slice(2);
    constructor(kind = "video") {
      this.kind = kind;
    }
    stop() {}
  }
  class FakeMediaStream {
    private tracks: FakeTrack[];
    constructor(tracks: FakeTrack[] = []) {
      this.tracks = [...tracks];
    }
    getTracks() {
      return this.tracks;
    }
    getVideoTracks() {
      return this.tracks.filter((t) => t.kind === "video");
    }
    getAudioTracks() {
      return this.tracks.filter((t) => t.kind === "audio");
    }
    addTrack(t: FakeTrack) {
      this.tracks.push(t);
    }
  }
  // @ts-expect-error jsdom polyfill
  globalThis.MediaStream = FakeMediaStream;
  // @ts-expect-error jsdom polyfill
  globalThis.MediaStreamTrack = FakeTrack;
}

if (!globalThis.crypto?.randomUUID) {
  Object.defineProperty(globalThis, "crypto", {
    value: { randomUUID: () => "00000000-0000-4000-8000-000000000000" },
    configurable: true,
  });
}

// sonner toast is used all over the hook; silence it.
vi.mock("sonner", () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {} }) }));
