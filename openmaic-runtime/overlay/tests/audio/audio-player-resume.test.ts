import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioPlayer } from "@/lib/utils/audio-player";
import { PlaybackEngine } from "@/lib/playback/engine";
import type { ActionEngine } from "@/lib/action/engine";
import type { Scene } from "@/lib/types/stage";

const bytes = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock("@/lib/media/resolve-audio-bytes", () => ({
  resolveAudioBlob: bytes.resolve,
}));
const media: TestAudio[] = [];
const players: AudioPlayer[] = [];
const engines: PlaybackEngine[] = [];

/** A media adapter dispatching through AudioPlayer's actual installed listener. */
class TestAudio extends EventTarget {
  src = "";
  paused = true;
  ended = false;
  currentTime = 0;
  duration = 5.36;
  volume = 1;
  defaultPlaybackRate = 1;
  playbackRate = 1;
  onended: ((event: Event) => void) | null = null;
  constructor() {
    super();
    media.push(this);
  }
  play = vi.fn(async () => {
    this.paused = false;
    this.ended = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  load = vi.fn();
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
  finish() {
    this.paused = true;
    this.ended = true;
    this.currentTime = this.duration;
    const event = new Event("ended");
    this.onended?.(event);
    this.dispatchEvent(event);
  }
}
function player() {
  const instance = new AudioPlayer();
  players.push(instance);
  return instance;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}
async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

beforeEach(() => {
  bytes.resolve.mockReset();
  bytes.resolve.mockResolvedValue(new Blob(["audio"]));
  media.length = 0;
  vi.stubGlobal("Audio", TestAudio);
  class URLStub extends URL {}
  Object.assign(URLStub, {
    createObjectURL: vi.fn(() => "blob:fixture"),
    revokeObjectURL: vi.fn(),
  });
  vi.stubGlobal("URL", URLStub);
});
afterEach(() => {
  engines.splice(0).forEach((engine) => engine.stop());
  players.splice(0).forEach((instance) => instance.destroy());
  vi.unstubAllGlobals();
});

describe("AudioPlayer resumed narration completion ownership", () => {
  for (const source of ["blob", "runtime-url"] as const) {
    it(
      "notifies once after pause/resume of the same " +
        source +
        " media element",
      async () => {
        const instance = player();
        const ended = vi.fn();
        instance.onEnded(ended);
        const runtime =
          "/mira/runtime-audio/formal_audio_asset_" + "a".repeat(48);
        await instance.play(
          "recording",
          source === "runtime-url" ? runtime : undefined,
        );
        const original = media[0];
        instance.pause();
        expect(await instance.resume()).toBe(true);
        expect(media).toHaveLength(1);
        expect(media[0]).toBe(original);
        original.finish();
        original.finish();
        expect(ended).toHaveBeenCalledTimes(1);
      },
    );
  }

  it("advances the real playback engine to the next speech after resumed media ends", async () => {
    const instance = player();
    const started = vi.fn();
    const actions = ["first", "next"].map((id) => ({
      id,
      type: "speech",
      text: id,
      audioId: id,
    }));
    const scene = {
      id: "scene",
      stageId: "room",
      type: "slide",
      actions,
    } as Scene;
    const action = {
      execute: vi.fn(),
      clearEffects: vi.fn(),
    } as unknown as ActionEngine;
    const engine = new PlaybackEngine([scene], action, instance, {
      onSpeechStart: started,
    });
    engines.push(engine);
    engine.start();
    await vi.waitFor(() => expect(media).toHaveLength(1));
    engine.pause();
    engine.resume();
    await flush();
    media[0].finish();
    await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(2));
    expect(started.mock.calls.map((call) => call[0])).toEqual([
      "first",
      "next",
    ]);
    await vi.waitFor(() => expect(media[0].play).toHaveBeenCalledTimes(3));
    expect(media).toHaveLength(1);
  });

  it("keeps repeated pauses on the same owned element resumable", async () => {
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    await instance.play("first");
    instance.pause();
    instance.pause();
    expect(await instance.resume()).toBe(true);
    instance.pause();
    expect(await instance.resume()).toBe(true);
    media[0].finish();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("does not complete stopped or replaced media after it was resumed", async () => {
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    const runtime =
      "/mira/runtime-audio/formal_audio_asset_" + "a".repeat(48);
    await instance.play("first", runtime);
    instance.pause();
    await instance.resume();
    const old = media[0];
    await instance.play("replacement");
    old.finish();
    expect(ended).not.toHaveBeenCalled();
    const current = media[1];
    instance.stop();
    current.finish();
    expect(ended).not.toHaveBeenCalled();
    expect(await instance.resume()).toBe(false);
  });

  it("cancels pending byte resolution on pause without starting a new element", async () => {
    const pending = deferred<Blob>();
    bytes.resolve.mockReturnValueOnce(pending.promise);
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    const playing = instance.play("pending");
    await flush();
    instance.pause();
    pending.resolve(new Blob(["late"]));
    expect(await playing).toBe(false);
    expect(media).toHaveLength(0);
    expect(ended).not.toHaveBeenCalled();
  });

  it("cannot resurrect the old element while a replacement request is pending or cancelled", async () => {
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    await instance.play("first");
    const old = media[0];
    const pending = deferred<Blob>();
    bytes.resolve.mockReturnValueOnce(pending.promise);
    const replacing = instance.play("replacement");
    await flush();
    instance.pause();
    expect(await instance.resume()).toBe(false);
    old.finish();
    expect(ended).not.toHaveBeenCalled();
    pending.resolve(new Blob(["late"]));
    expect(await replacing).toBe(false);
    expect(media).toHaveLength(1);
  });

  it("does not complete a stopped resume attempt that resolves late", async () => {
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    await instance.play("first");
    instance.pause();
    const pending = deferred<void>();
    media[0].play.mockImplementationOnce(() => pending.promise);
    const resumed = instance.resume();
    instance.stop();
    media[0].finish();
    pending.resolve();
    expect(await resumed).toBe(false);
    expect(ended).not.toHaveBeenCalled();
  });

  it("does not allow a failed resume to report a later completion", async () => {
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    await instance.play("first");
    instance.pause();
    media[0].play.mockRejectedValueOnce(new Error("play denied"));
    await expect(instance.resume()).rejects.toThrow("play denied");
    media[0].finish();
    expect(ended).not.toHaveBeenCalled();
  });

  it("keeps recorded-demo cancellation separate from narration resume", async () => {
    const instance = player();
    const ended = vi.fn();
    instance.onEnded(ended);
    const classroom = "tbpub_" + "a".repeat(24);
    const hash = "b".repeat(64);
    const pending = instance.playDemoRecording(
      {
        sha256: hash,
        audioUrl:
          "/api/classroom-media/" + classroom + "/audio/" + hash + ".wav",
      },
      classroom,
      new AbortController().signal,
    );
    const rejected = expect(pending).rejects.toMatchObject({
      name: "AbortError",
    });
    instance.pause();
    await rejected;
    expect(await instance.resume()).toBe(false);
    media[0].finish();
    expect(ended).not.toHaveBeenCalled();
  });
});
