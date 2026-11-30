export interface SilentMicUtterance {
  pcm: Float32Array;
  sampleRate: number;
  wavBlob: Blob;
  durationMs: number;
}

export interface SilentMicController {
  stop: () => void;
  isActive: () => boolean;
}

export interface SilentMicOptions {
  shouldPauseCapture?: () => boolean;
  onUtterance: (utterance: SilentMicUtterance) => void | Promise<void>;
  onPermissionDenied?: () => void;
  onError?: (err: Error) => void;
}

export function isSilentMicSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  return Boolean(
    typeof navigator.mediaDevices?.getUserMedia === "function" && Ctx
  );
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function encodeMonoWav16k(
  samples: Float32Array,
  inputSampleRate: number
): Blob {
  const targetRate = 16000;
  let resampled: Float32Array;

  if (inputSampleRate === targetRate || inputSampleRate <= 0) {
    resampled = samples;
  } else {
    const ratio = inputSampleRate / targetRate;
    const outLen = Math.max(1, Math.floor(samples.length / ratio));
    resampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const srcPos = i * ratio;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      const s0 = samples[idx] ?? 0;
      const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
      resampled[i] = s0 + (s1 - s0) * frac;
    }
  }

  const numSamples = resampled.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(
      offset,
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff),
      true
    );
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export async function startSilentMicListener(
  options: SilentMicOptions
): Promise<SilentMicController | null> {
  if (!isSilentMicSupported()) {
    return null;
  }

  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const domErr = err as { name?: string };
    if (
      domErr?.name === "NotAllowedError" ||
      domErr?.name === "PermissionDeniedError" ||
      domErr?.name === "SecurityError"
    ) {
      options.onPermissionDenied?.();
    } else {
      options.onError?.(
        err instanceof Error ? err : new Error("Microphone capture failed.")
      );
    }
    return null;
  }

  let ctx: AudioContext;
  try {
    ctx = new Ctx();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    options.onError?.(
      err instanceof Error ? err : new Error("Audio engine could not start.")
    );
    return null;
  }

  const source = ctx.createMediaStreamSource(stream);
  // Zero-gain sink guarantees completely silent capture (no playback/chime)
  const muteGain = ctx.createGain();
  muteGain.gain.value = 0;

  if (typeof ctx.createScriptProcessor !== "function") {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
    return null;
  }

  const processor = ctx.createScriptProcessor(2048, 1, 1);
  const sampleRate = ctx.sampleRate || 48000;
  const maxPreRollBlocks = Math.max(4, Math.ceil((0.55 * sampleRate) / 2048));

  let stopped = false;
  let noiseFloorRms = 0.008;
  let inSpeech = false;
  let onsetCount = 0;
  let silenceMs = 0;
  let voicedMs = 0;
  let preRollBlocks: Float32Array[] = [];
  let utteranceBlocks: Float32Array[] = [];
  let utteranceSamples = 0;
  let peakAmplitude = 0;

  const resetVadState = () => {
    inSpeech = false;
    onsetCount = 0;
    silenceMs = 0;
    voicedMs = 0;
    preRollBlocks = [];
    utteranceBlocks = [];
    utteranceSamples = 0;
    peakAmplitude = 0;
  };

  const commitUtterance = () => {
    const blocks = utteranceBlocks;
    const totalSamples = utteranceSamples;
    const capturedVoicedMs = voicedMs;
    const capturedPeak = peakAmplitude;
    resetVadState();

    if (totalSamples <= 0 || capturedVoicedMs < 180 || capturedPeak < 0.025) {
      return;
    }

    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (let i = 0; i < blocks.length; i++) {
      merged.set(blocks[i], offset);
      offset += blocks[i].length;
    }

    const durationMs = (totalSamples / sampleRate) * 1000;
    const wavBlob = encodeMonoWav16k(merged, sampleRate);
    void Promise.resolve(
      options.onUtterance({
        pcm: merged,
        sampleRate,
        wavBlob,
        durationMs,
      })
    ).catch(() => {
      // Errors handled by caller
    });
  };

  processor.onaudioprocess = (ev) => {
    if (stopped) return;
    if (options.shouldPauseCapture?.()) {
      if (inSpeech || preRollBlocks.length > 0 || onsetCount > 0) {
        resetVadState();
      }
      return;
    }

    const input = ev.inputBuffer.getChannelData(0);
    const block = new Float32Array(input);
    const blockMs = (block.length / sampleRate) * 1000;

    let sumSq = 0;
    let blockPeak = 0;
    for (let i = 0; i < block.length; i++) {
      const s = block[i];
      sumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > blockPeak) blockPeak = abs;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, block.length));

    if (!inSpeech) {
      noiseFloorRms = Math.min(
        0.032,
        Math.max(0.003, noiseFloorRms * 0.94 + rms * 0.06)
      );
    }

    const onsetThreshold = Math.max(0.018, noiseFloorRms * 2.5);
    const sustainThreshold = Math.max(0.012, noiseFloorRms * 1.75);

    if (!inSpeech) {
      preRollBlocks.push(block);
      if (preRollBlocks.length > maxPreRollBlocks) {
        preRollBlocks.shift();
      }
      if (rms >= onsetThreshold) {
        onsetCount += 1;
        if (blockPeak > peakAmplitude) peakAmplitude = blockPeak;
        if (onsetCount >= 2) {
          inSpeech = true;
          silenceMs = 0;
          voicedMs = onsetCount * blockMs;
          utteranceBlocks = [...preRollBlocks];
          utteranceSamples = utteranceBlocks.reduce((acc, b) => acc + b.length, 0);
          preRollBlocks = [];
        }
      } else {
        onsetCount = 0;
        peakAmplitude = 0;
      }
      return;
    }

    utteranceBlocks.push(block);
    utteranceSamples += block.length;
    if (blockPeak > peakAmplitude) peakAmplitude = blockPeak;

    if (rms >= sustainThreshold) {
      silenceMs = 0;
      voicedMs += blockMs;
    } else {
      silenceMs += blockMs;
    }

    const utteranceMs = (utteranceSamples / sampleRate) * 1000;
    if ((silenceMs >= 620 && utteranceMs >= 420) || utteranceMs >= 9500) {
      commitUtterance();
    }
  };

  source.connect(processor);
  processor.connect(muteGain);
  muteGain.connect(ctx.destination);

  const resumeIfSuspended = () => {
    if (!stopped && ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
  };
  window.addEventListener("pointerdown", resumeIfSuspended, { passive: true });
  window.addEventListener("keydown", resumeIfSuspended, { passive: true });

  return {
    isActive: () => !stopped,
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.removeEventListener("pointerdown", resumeIfSuspended);
      window.removeEventListener("keydown", resumeIfSuspended);
      processor.onaudioprocess = null;
      try {
        source.disconnect();
        processor.disconnect();
        muteGain.disconnect();
      } catch {
        // ignore disconnect errors
      }
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
      resetVadState();
    },
  };
}
