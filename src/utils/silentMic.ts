export interface SilentMicUtterance {
  pcm: Float32Array;
  sampleRate: number;
  wavBlob: Blob;
  durationMs: number;
  rms: number;
  noiseFloorRms: number;
}

export interface SilentMicController {
  stop: () => void;
  isActive: () => boolean;
  resume: () => Promise<void>;
}

export interface SilentMicOptions {
  audioContext?: AudioContext;
  existingStream?: MediaStream;
  shouldPauseCapture?: () => boolean;
  isAiSpeaking?: () => boolean;
  onBargeIn?: () => void | Promise<void>;
  onUtterance: (utterance: SilentMicUtterance) => void | Promise<void>;
  onAudioLevel?: (level: number, bands: [number, number, number, number]) => void;
  onPermissionDenied?: () => void;
  onError?: (err: Error) => void;
}

export function hasHumanSpeech(pcm: Float32Array, sampleRate: number): boolean {
  if (!pcm || pcm.length < Math.floor((sampleRate || 16000) * 0.055)) {
    return false;
  }
  const frameLen = Math.max(128, Math.floor((sampleRate || 16000) * 0.02));
  let voicedFrames = 0;
  let strongFrames = 0;

  for (let start = 0; start + frameLen <= pcm.length; start += frameLen) {
    let sumSq = 0;
    let peak = 0;
    let zc = 0;
    let prev = pcm[start];
    for (let i = start; i < start + frameLen; i++) {
      const s = pcm[i];
      sumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > peak) peak = abs;
      if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) {
        zc += 1;
      }
      prev = s;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    const zcr = zc / frameLen;
    if (rms >= 0.008 && peak >= 0.02 && zcr >= 0.006 && zcr <= 0.42) {
      voicedFrames += 1;
      if (rms >= 0.02) strongFrames += 1;
    }
  }

  return voicedFrames >= 2 || (voicedFrames >= 1 && strongFrames >= 1);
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

function normalizeAndTrimSpeech(
  blocks: Float32Array[],
  sustainThreshold: number
): Float32Array {
  if (blocks.length === 0) return new Float32Array(0);

  let firstActive = -1;
  let lastActive = -1;
  let maxPeak = 0;

  for (let b = 0; b < blocks.length; b++) {
    const blk = blocks[b];
    let sumSq = 0;
    let pk = 0;
    for (let i = 0; i < blk.length; i++) {
      const s = blk[i];
      sumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > pk) pk = abs;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, blk.length));
    if (pk > maxPeak) maxPeak = pk;
    if (rms >= sustainThreshold * 0.78 || pk >= 0.024) {
      if (firstActive === -1) firstActive = b;
      lastActive = b;
    }
  }

  // Keep ~75ms padding on both sides so initial consonant sounds are never clipped
  const padBlocks = 4;
  const startIdx = firstActive >= 0 ? Math.max(0, firstActive - padBlocks) : 0;
  const endIdx =
    lastActive >= 0 ? Math.min(blocks.length - 1, lastActive + padBlocks) : blocks.length - 1;

  let totalSamples = 0;
  for (let b = startIdx; b <= endIdx; b++) {
    totalSamples += blocks[b].length;
  }

  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (let b = startIdx; b <= endIdx; b++) {
    merged.set(blocks[b], offset);
    offset += blocks[b].length;
  }

  // Gently normalize quiet foreground voices so Gemini hears speech clearly even on quiet mics
  if (maxPeak > 0.015 && maxPeak < 0.45) {
    const gain = Math.min(5.5, 0.58 / maxPeak);
    for (let i = 0; i < merged.length; i++) {
      const v = merged[i] * gain;
      merged[i] = v > 1 ? 1 : v < -1 ? -1 : v;
    }
  }

  return merged;
}

export function encodeMonoWav16k(
  samples: Float32Array,
  inputSampleRate: number,
  targetRate = 12000
): Blob {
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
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

export type MicBlockReason = "insecure" | "in_app" | "iframe" | "browser_blocked";

export function isEmbeddedInIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|Twitter|MicroMessenger|;\s*wv\)/i.test(
    navigator.userAgent || ""
  );
}

export function detectMicBlockReason(err?: unknown): MicBlockReason {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "insecure";
  }
  const msg = String((err as { message?: string } | undefined)?.message || "").toLowerCase();
  const isPolicyBlock = /policy|disallowed|feature/i.test(msg);
  if (isInAppBrowser()) {
    return "in_app";
  }
  if (isPolicyBlock) {
    return "iframe";
  }
  if (isEmbeddedInIframe() && (msg.includes("permission") || msg.includes("not allowed") || !msg)) {
    return "iframe";
  }
  return "browser_blocked";
}

export async function acquireMicrophoneStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
  } catch (err) {
    const domErr = err as { name?: string };
    if (
      domErr?.name === "NotAllowedError" ||
      domErr?.name === "PermissionDeniedError" ||
      domErr?.name === "SecurityError" ||
      domErr?.name === "NotFoundError" ||
      domErr?.name === "DevicesNotFoundError"
    ) {
      throw err;
    }
    // Retry with minimal constraint for devices/browsers that reject strict audio flags
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

export async function startSilentMicListener(
  options: SilentMicOptions
): Promise<SilentMicController | null> {
  const hasLiveExisting = Boolean(
    options.existingStream &&
      options.existingStream.getAudioTracks().some((t) => t.readyState === "live")
  );
  if (!isSilentMicSupported()) {
    if (hasLiveExisting) {
      options.existingStream?.getTracks().forEach((t) => t.stop());
    }
    options.onError?.(new Error("Microphone is not supported in this browser."));
    return null;
  }

  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) {
    if (hasLiveExisting) {
      options.existingStream?.getTracks().forEach((t) => t.stop());
    }
    options.onError?.(new Error("Audio engine is not supported in this browser."));
    return null;
  }

  let stream: MediaStream;
  if (hasLiveExisting && options.existingStream) {
    stream = options.existingStream;
  } else {
    try {
      stream = await acquireMicrophoneStream();
    } catch (err) {
      const domErr = err as { name?: string };
      if (
        domErr?.name === "NotAllowedError" ||
        domErr?.name === "PermissionDeniedError" ||
        domErr?.name === "SecurityError"
      ) {
        options.onPermissionDenied?.();
      } else if (
        domErr?.name === "NotFoundError" ||
        domErr?.name === "DevicesNotFoundError"
      ) {
        options.onError?.(new Error("No microphone found on this device."));
      } else if (
        domErr?.name === "NotReadableError" ||
        domErr?.name === "TrackStartError"
      ) {
        options.onError?.(
          new Error("Microphone is busy in another app. Close it and try again.")
        );
      } else {
        options.onError?.(
          err instanceof Error ? err : new Error("Microphone capture failed.")
        );
      }
      return null;
    }
  }

  let ctx: AudioContext;
  let ownsContext = false;
  try {
    if (options.audioContext && options.audioContext.state !== "closed") {
      ctx = options.audioContext;
    } else {
      try {
        ctx = new Ctx({ latencyHint: "interactive" });
      } catch {
        ctx = new Ctx();
      }
      ownsContext = true;
    }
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
  const highPass = ctx.createBiquadFilter();
  highPass.type = "highpass";
  highPass.frequency.value = 95;
  highPass.Q.value = 0.7;

  const lowPass = ctx.createBiquadFilter();
  lowPass.type = "lowpass";
  lowPass.frequency.value = 4000;
  lowPass.Q.value = 0.7;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  analyser.smoothingTimeConstant = 0.65;
  const freqBins = new Uint8Array(analyser.frequencyBinCount);

  // Zero-gain sink guarantees completely silent capture (no playback/chime)
  const muteGain = ctx.createGain();
  muteGain.gain.value = 0;

  if (typeof ctx.createScriptProcessor !== "function") {
    stream.getTracks().forEach((t) => t.stop());
    if (ownsContext) {
      void ctx.close().catch(() => undefined);
    }
    options.onError?.(
      new Error("Live microphone processing is not supported in this browser.")
    );
    return null;
  }

  const processor = ctx.createScriptProcessor(1024, 1, 1);
  const sampleRate = ctx.sampleRate || 48000;
  const maxPreRollBlocks = Math.max(5, Math.ceil((0.3 * sampleRate) / 1024));

  let stopped = false;
  let lastAudioProcessAt = Date.now();
  let mutedSince: number | null = null;
  let noiseFloorRms = 0.008;
  let inSpeech = false;
  let onsetCount = 0;
  let silenceMs = 0;
  let voicedMs = 0;
  let voicedRmsSum = 0;
  let voicedBlockCount = 0;
  let preRollBlocks: Float32Array[] = [];
  let utteranceBlocks: Float32Array[] = [];
  let utteranceSamples = 0;
  let peakAmplitude = 0;
  let bargeInBlocks = 0;
  let bargeInSlices: Float32Array[] = [];
  let bargeCooldownUntil = 0;

  const resetVadState = () => {
    inSpeech = false;
    onsetCount = 0;
    silenceMs = 0;
    voicedMs = 0;
    voicedRmsSum = 0;
    voicedBlockCount = 0;
    preRollBlocks = [];
    utteranceBlocks = [];
    utteranceSamples = 0;
    peakAmplitude = 0;
    bargeInBlocks = 0;
    bargeInSlices = [];
  };

  const commitUtterance = (sustainThreshold: number) => {
    const blocks = utteranceBlocks;
    const totalSamples = utteranceSamples;
    const capturedVoicedMs = voicedMs;
    const capturedPeak = peakAmplitude;
    const avgVoicedRms =
      voicedBlockCount > 0 ? voicedRmsSum / voicedBlockCount : 0;
    resetVadState();

    // Reject ultra-brief clicks while reliably capturing short spoken commands like "mute"
    const minVoicedMs = 60;
    if (
      totalSamples <= 0 ||
      capturedVoicedMs < minVoicedMs ||
      capturedPeak < 0.02 ||
      avgVoicedRms < 0.008
    ) {
      return;
    }

    const trimmedNormalized = normalizeAndTrimSpeech(blocks, sustainThreshold);
    if (trimmedNormalized.length <= 0) return;

    const durationMs = (trimmedNormalized.length / sampleRate) * 1000;
    // 12kHz mono WAV cuts network upload size by 25% while keeping full 100Hz-4kHz speech fidelity
    const wavBlob = encodeMonoWav16k(trimmedNormalized, sampleRate, 12000);
    void Promise.resolve(
      options.onUtterance({
        pcm: trimmedNormalized,
        sampleRate,
        wavBlob,
        durationMs,
        rms: avgVoicedRms,
        noiseFloorRms,
      })
    ).catch(() => {
      // Errors handled by caller
    });
  };

  processor.onaudioprocess = (ev) => {
    if (stopped) return;
    lastAudioProcessAt = Date.now();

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

    if (options.onAudioLevel) {
      analyser.getByteFrequencyData(freqBins);
      const binGroup = Math.max(1, Math.floor(freqBins.length / 4));
      const bandAvg = (groupIdx: number) => {
        const start = groupIdx * binGroup;
        const end = Math.min(freqBins.length, start + binGroup);
        let total = 0;
        for (let i = start; i < end; i++) total += freqBins[i];
        return Math.min(1, total / Math.max(1, (end - start) * 200));
      };
      const normalizedLevel = Math.min(1, Math.max(0, (rms - 0.004) / 0.11));
      options.onAudioLevel(normalizedLevel, [
        bandAvg(0),
        bandAvg(1),
        bandAvg(2),
        bandAvg(3),
      ]);
    }

    if (options.shouldPauseCapture?.()) {
      if (inSpeech || preRollBlocks.length > 0 || onsetCount > 0 || bargeInBlocks > 0) {
        resetVadState();
      }
      return;
    }

    // While AI is speaking, detect sustained foreground human speech -> stop AI silently & keep recording user's full sentence
    if (options.isAiSpeaking?.()) {
      if (inSpeech || preRollBlocks.length > 0 || onsetCount > 0) {
        inSpeech = false;
        onsetCount = 0;
        silenceMs = 0;
        voicedMs = 0;
        preRollBlocks = [];
        utteranceBlocks = [];
        utteranceSamples = 0;
      }
      if (Date.now() < bargeCooldownUntil) {
        bargeInBlocks = 0;
        bargeInSlices = [];
        return;
      }
      const bargeRmsThreshold = Math.max(0.058, noiseFloorRms * 3.8);
      if (rms >= bargeRmsThreshold && blockPeak >= 0.085) {
        bargeInBlocks += 1;
        bargeInSlices.push(block);
        if (bargeInBlocks >= 7) {
          const totalLen = bargeInSlices.reduce((acc, b) => acc + b.length, 0);
          const mergedBarge = new Float32Array(totalLen);
          let off = 0;
          let sumRms = 0;
          let maxPk = 0;
          for (let i = 0; i < bargeInSlices.length; i++) {
            const sl = bargeInSlices[i];
            mergedBarge.set(sl, off);
            off += sl.length;
            let sq = 0;
            for (let j = 0; j < sl.length; j++) {
              const v = sl[j];
              sq += v * v;
              const av = v < 0 ? -v : v;
              if (av > maxPk) maxPk = av;
            }
            sumRms += Math.sqrt(sq / Math.max(1, sl.length));
          }
          if (hasHumanSpeech(mergedBarge, sampleRate)) {
            const capturedSlices = [...bargeInSlices];
            const capturedCount = capturedSlices.length;
            resetVadState();
            bargeCooldownUntil = Date.now() + 900;
            void Promise.resolve(options.onBargeIn?.()).catch(() => {
              // Errors handled by caller
            });
            // Keep recording the rest of the user's sentence seamlessly
            inSpeech = true;
            silenceMs = 0;
            voicedMs = capturedCount * blockMs;
            voicedRmsSum = sumRms;
            voicedBlockCount = capturedCount;
            peakAmplitude = maxPk;
            utteranceBlocks = capturedSlices;
            utteranceSamples = totalLen;
          } else {
            bargeInBlocks = 0;
            bargeInSlices = [];
          }
        }
      } else {
        bargeInBlocks = 0;
        bargeInSlices = [];
      }
      return;
    }

    bargeInBlocks = 0;
    bargeInSlices = [];

    if (!inSpeech) {
      noiseFloorRms = Math.min(
        0.032,
        Math.max(0.004, noiseFloorRms * 0.94 + rms * 0.06)
      );
    }

    const onsetThreshold = Math.max(0.013, noiseFloorRms * 2.0);
    const sustainThreshold = Math.max(0.009, noiseFloorRms * 1.45);

    if (!inSpeech) {
      preRollBlocks.push(block);
      if (preRollBlocks.length > maxPreRollBlocks) {
        preRollBlocks.shift();
      }
      if (rms >= onsetThreshold && blockPeak >= 0.022) {
        onsetCount += 1;
        voicedRmsSum += rms;
        voicedBlockCount += 1;
        if (blockPeak > peakAmplitude) peakAmplitude = blockPeak;
        // Fast onset: 2 blocks (~42ms) triggers cleanly so the start of speech is never missed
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
        voicedRmsSum = 0;
        voicedBlockCount = 0;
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
      voicedRmsSum += rms;
      voicedBlockCount += 1;
    } else {
      silenceMs += blockMs;
    }

    const utteranceMs = (utteranceSamples / sampleRate) * 1000;
    const requiredSilenceMs = 460;
    const minUtteranceMs = 300;
    if ((silenceMs >= requiredSilenceMs && utteranceMs >= minUtteranceMs) || utteranceMs >= 12000) {
      commitUtterance(sustainThreshold);
    }
  };

  source.connect(highPass);
  highPass.connect(lowPass);
  lowPass.connect(analyser);
  lowPass.connect(processor);
  processor.connect(muteGain);
  muteGain.connect(ctx.destination);

  const resumeIfSuspended = async (): Promise<void> => {
    if (stopped) return;
    if (ctx.state !== "running") {
      try {
        await ctx.resume();
      } catch {
        // ignore resume errors while suspended
      }
    }
  };

  const handleStateChange = () => {
    if (!stopped && ctx.state !== "running") {
      void resumeIfSuspended();
    }
  };

  const handleVisibilityOrFocus = () => {
    void resumeIfSuspended();
  };

  const audioTracks = stream.getAudioTracks();
  let watchdogId: number | null = null;

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    if (watchdogId !== null) {
      window.clearInterval(watchdogId);
      watchdogId = null;
    }
    ctx.removeEventListener("statechange", handleStateChange);
    document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    window.removeEventListener("focus", handleVisibilityOrFocus);
    window.removeEventListener("pointerdown", handleVisibilityOrFocus);
    window.removeEventListener("keydown", handleVisibilityOrFocus);
    for (const track of audioTracks) {
      track.removeEventListener("ended", handleTrackEnded);
      track.removeEventListener("unmute", handleVisibilityOrFocus);
    }
    processor.onaudioprocess = null;
    options.onAudioLevel?.(0, [0, 0, 0, 0]);
    try {
      source.disconnect();
      highPass.disconnect();
      lowPass.disconnect();
      analyser.disconnect();
      processor.disconnect();
      muteGain.disconnect();
    } catch {
      // ignore disconnect errors
    }
    stream.getTracks().forEach((t) => t.stop());
    if (ownsContext) {
      void ctx.close().catch(() => undefined);
    }
    resetVadState();
  };

  const handleTrackEnded = () => {
    if (stopped) return;
    cleanup();
    options.onError?.(new Error("Microphone stream ended."));
  };

  ctx.addEventListener("statechange", handleStateChange);
  document.addEventListener("visibilitychange", handleVisibilityOrFocus);
  window.addEventListener("focus", handleVisibilityOrFocus);
  window.addEventListener("pointerdown", handleVisibilityOrFocus, { passive: true });
  window.addEventListener("keydown", handleVisibilityOrFocus, { passive: true });
  for (const track of audioTracks) {
    track.addEventListener("ended", handleTrackEnded);
    track.addEventListener("unmute", handleVisibilityOrFocus);
  }

  watchdogId = window.setInterval(() => {
    if (stopped) return;
    if (ctx.state !== "running") {
      void resumeIfSuspended();
    }
    if (audioTracks.some((t) => t.readyState === "ended")) {
      handleTrackEnded();
      return;
    }
    const allMuted = audioTracks.length > 0 && audioTracks.every((t) => t.muted);
    if (allMuted) {
      if (mutedSince === null) {
        mutedSince = Date.now();
      } else if (Date.now() - mutedSince >= 3500) {
        cleanup();
        options.onError?.(new Error("Microphone track muted by OS."));
        return;
      }
    } else {
      mutedSince = null;
    }
    const stalledFor = Date.now() - lastAudioProcessAt;
    if (stalledFor > 3000) {
      void resumeIfSuspended();
    }
    if (stalledFor > 6500) {
      cleanup();
      options.onError?.(new Error("Microphone capture stalled in background."));
    }
  }, 1000);

  return {
    isActive: () => !stopped,
    resume: resumeIfSuspended,
    stop: cleanup,
  };
}
