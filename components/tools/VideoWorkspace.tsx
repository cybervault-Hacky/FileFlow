"use client";
/**
 * Video watermark utility — canvas + MediaRecorder masking, entirely
 * in-browser. Frames are drawn from the video element to a canvas,
 * the chosen region is blurred / filled / covered during the chosen
 * time window, and the canvas stream is recorded. Audio is routed
 * through Web Audio (or an element capture stream) where the browser
 * exposes it. Nothing is uploaded; the UI states the real-time and
 * codec limits plainly.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Download, Loader2, Pause, Play, Square, Video } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import Magnetic from "../animations/Magnetic";
import { Field, Segmented, inputStyle } from "./controls";
import {
  ErrorBanner,
  ShareResultButton,
  SizesSummary,
  SURFACE_CARD,
  TwoColumn,
  WorkspaceHeader,
} from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import { downloadBlob } from "@/lib/image/image-download";
import { fitWithin } from "@/lib/image/image-processor";
import { drawBlurredRegion } from "@/lib/image/watermark-mask";
import { validateImageFile } from "@/lib/image/image-validation";
import {
  buildVideoOutputFilename,
  chooseVideoMimeType,
  clampNormalizedRegion,
  extensionForVideoMime,
  isMaskActiveAt,
  regionToPixels,
  validateVideoFile,
  validateVideoTimeRange,
  videoRangeProgress,
  type NormalizedRegion,
  type VideoMaskMode,
} from "@/lib/video/video-watermark";
import { useCreditGate } from "@/components/credits/useCreditGate";
import { useRecordHistory } from "@/components/auth/useRecordHistory";

interface SourceVideo {
  file: File;
  url: string;
  duration: number;
  width: number;
  height: number;
}

interface VideoResult {
  blob: Blob;
  url: string;
  filename: string;
  mime: string;
  size: number;
  audioIncluded: boolean;
}

type Status = "empty" | "loading" | "ready" | "processing" | "success" | "error";

const SCALE_OPTIONS = ["Original", "1920px", "1280px", "854px"] as const;
const BITRATE_OPTIONS = ["Balanced · 5 Mb/s", "Smaller · 2.5 Mb/s", "Sharper · 10 Mb/s"] as const;

function supportsCtxFilter(ctx: CanvasRenderingContext2D): boolean {
  try {
    ctx.filter = "blur(2px)";
    return ctx.filter.includes("blur");
  } catch {
    return false;
  }
}

export default function VideoWorkspace({ tool }: { tool: Tool }) {
  const [status, setStatus] = useState<Status>("empty");
  const [source, setSource] = useState<SourceVideo | null>(null);
  const [result, setResult] = useState<VideoResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [region, setRegion] = useState<NormalizedRegion>({ x: 0.72, y: 0.04, w: 0.24, h: 0.16 });
  const [mode, setMode] = useState<VideoMaskMode>("blur");
  const [blurPx, setBlurPx] = useState(24);
  const [color, setColor] = useState("#111318");
  const [overlayUrl, setOverlayUrl] = useState<string | null>(null);
  const [startText, setStartText] = useState("0");
  const [endText, setEndText] = useState("");
  const [scaleLabel, setScaleLabel] = useState<(typeof SCALE_OPTIONS)[number]>("Original");
  const [bitrateLabel, setBitrateLabel] = useState<(typeof BITRATE_OPTIONS)[number]>(BITRATE_OPTIONS[0]);
  const [progress, setProgress] = useState(0);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recorderMime, setRecorderMime] = useState<string>("");

  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const sourceRef = useRef<SourceVideo | null>(null);
  const resultRef = useRef<VideoResult | null>(null);
  const overlayImgRef = useRef<HTMLImageElement | null>(null);
  const overlayUrlRef = useRef<string | null>(null);
  const cancelRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const audioRouteRef = useRef<{
    ctx: AudioContext;
    speakerGain: GainNode;
    recordGain: GainNode;
    stream: MediaStream;
  } | null>(null);
  const runToken = useRef(0);

  const processing = status === "processing";

  useEffect(() => {
    const mime =
      typeof MediaRecorder !== "undefined"
        ? chooseVideoMimeType((m) => MediaRecorder.isTypeSupported(m))
        : "";
    setRecorderMime(mime);
  }, []);

  useEffect(() => {
    return () => {
      runToken.current += 1;
      cancelRef.current = true;
      try { recorderRef.current?.stop(); } catch { /* already stopped */ }
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
      if (overlayUrlRef.current) URL.revokeObjectURL(overlayUrlRef.current);
      void audioRouteRef.current?.ctx.close().catch(() => undefined);
    };
  }, []);

  const clearResult = useCallback(() => {
    if (resultRef.current) {
      URL.revokeObjectURL(resultRef.current.url);
      resultRef.current = null;
    }
    setResult(null);
  }, []);

  const clearSource = useCallback(() => {
    if (sourceRef.current) {
      URL.revokeObjectURL(sourceRef.current.url);
      sourceRef.current = null;
    }
    setSource(null);
    setPlaybackTime(0);
    setPlaying(false);
  }, []);

  const invalidate = useCallback(() => {
    runToken.current += 1;
    clearResult();
    setError(null);
    setNotice(null);
    setProgress(0);
    setStatus((s) => (s === "success" || s === "error" ? "ready" : s));
  }, [clearResult]);

  const onFiles = useCallback(
    async (next: PickedFile[]) => {
      if (processing) return;
      const picked = next.find((f) => f.file);
      if (!picked?.file) {
        runToken.current += 1;
        clearResult();
        clearSource();
        setError(null);
        setStatus("empty");
        return;
      }
      const file = picked.file;
      const invalid = validateVideoFile(file);
      if (invalid) {
        setError(invalid);
        setStatus("error");
        return;
      }
      const token = ++runToken.current;
      setStatus("loading");
      setError(null);
      setNotice(null);
      clearResult();
      clearSource();
      const url = URL.createObjectURL(file);
      const probe = document.createElement("video");
      probe.preload = "metadata";
      probe.src = url;
      try {
        await new Promise<void>((resolve, reject) => {
          probe.addEventListener("loadedmetadata", () => resolve(), { once: true });
          probe.addEventListener("error", () => reject(new Error("load")), { once: true });
        });
        let duration = probe.duration;
        if (!Number.isFinite(duration)) {
          // Some MediaRecorder WebMs report Infinity until seeked to the end.
          await new Promise<void>((resolve) => {
            probe.addEventListener("durationchange", () => resolve(), { once: true });
            probe.currentTime = Number.MAX_SAFE_INTEGER;
            window.setTimeout(resolve, 1500);
          });
          duration = probe.duration;
        }
        if (token !== runToken.current) {
          URL.revokeObjectURL(url);
          return;
        }
        if (!Number.isFinite(duration) || duration <= 0 || !probe.videoWidth) {
          URL.revokeObjectURL(url);
          setError("This browser couldn’t read that video’s duration/dimensions. Try an MP4 or WebM file.");
          setStatus("error");
          return;
        }
        const info: SourceVideo = { file, url, duration, width: probe.videoWidth, height: probe.videoHeight };
        sourceRef.current = info;
        setSource(info);
        setStartText("0");
        setEndText(duration.toFixed(1));
        setStatus("ready");
      } catch {
        URL.revokeObjectURL(url);
        if (token !== runToken.current) return;
        setError("That video couldn’t be loaded by this browser — its codec may be unsupported here (try MP4/WebM).");
        setStatus("error");
      }
    },
    [clearResult, clearSource, processing]
  );

  const onOverlayFile = async (file: File | undefined) => {
    if (!file) return;
    const check = await validateImageFile(file);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      setError("That overlay image couldn’t be decoded.");
      return;
    }
    if (overlayUrlRef.current) URL.revokeObjectURL(overlayUrlRef.current);
    overlayUrlRef.current = url;
    overlayImgRef.current = img;
    setOverlayUrl(url);
    setError(null);
    invalidate();
  };

  // ---------------------------------------------------------- region drag

  const localPoint = (clientX: number, clientY: number) => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
    };
  };

  const onRegionPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (processing || !source) return;
    const point = localPoint(e.clientX, e.clientY);
    if (!point) return;
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragStartRef.current = point;
    setRegion({ x: point.x, y: point.y, w: 0.01, h: 0.01 });
    invalidate();
  };

  const onRegionPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const point = localPoint(e.clientX, e.clientY);
    if (!point) return;
    setRegion(
      clampNormalizedRegion({
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        w: Math.abs(point.x - start.x),
        h: Math.abs(point.y - start.y),
      })
    );
  };

  const endRegionDrag = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setRegion((r) => clampNormalizedRegion(r));
  };

  const setRegionPct = (patch: Partial<Record<"x" | "y" | "w" | "h", string>>) => {
    invalidate();
    setRegion((r) => {
      const next = { ...r };
      (Object.keys(patch) as Array<"x" | "y" | "w" | "h">).forEach((key) => {
        const v = parseFloat(patch[key] ?? "");
        if (Number.isFinite(v)) next[key] = v / 100;
      });
      return clampNormalizedRegion(next);
    });
  };

  // ---------------------------------------------------------------- audio

  const obtainAudioTrack = async (video: HTMLVideoElement): Promise<MediaStreamTrack | null> => {
    // Preferred: Web Audio routing — captures the element's audio into a
    // MediaStreamDestination while silencing the speaker output during
    // the (real-time) recording pass.
    try {
      const AC = window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        if (!audioRouteRef.current) {
          const ctx = new AC();
          const mediaSource = ctx.createMediaElementSource(video);
          const recordDest = ctx.createMediaStreamDestination();
          const speakerGain = ctx.createGain();
          const recordGain = ctx.createGain();
          mediaSource.connect(recordGain);
          recordGain.connect(recordDest);
          mediaSource.connect(speakerGain);
          speakerGain.connect(ctx.destination);
          audioRouteRef.current = { ctx, speakerGain, recordGain, stream: recordDest.stream };
        }
        const route = audioRouteRef.current;
        route.speakerGain.gain.value = 0;
        route.recordGain.gain.value = 1;
        await route.ctx.resume();
        const track = route.stream.getAudioTracks()[0];
        if (track) return track;
      }
    } catch {
      /* fall through to element captureStream */
    }
    try {
      const withCapture = video as HTMLVideoElement & { captureStream?: () => MediaStream };
      const stream = withCapture.captureStream?.();
      return stream?.getAudioTracks()[0] ?? null;
    } catch {
      return null;
    }
  };

  const restoreAudio = () => {
    const route = audioRouteRef.current;
    if (route) {
      route.speakerGain.gain.value = 1;
      route.recordGain.gain.value = 0;
    }
  };

  // -------------------------------------------------------------- playback

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video || processing) return;
    if (video.paused) {
      try {
        await video.play();
        setPlaying(true);
      } catch {
        setError("Playback was blocked — press play again after interacting with the page.");
      }
    } else {
      video.pause();
      setPlaying(false);
    }
  };

  const seekPreview = (value: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(value)) return;
    invalidate();
    video.currentTime = Math.min(source?.duration ?? value, Math.max(0, value));
    setPlaybackTime(video.currentTime);
  };

  // ------------------------------------------------------------------- run

  const run = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!source || !video || !canvas || processing) return;
    if (!recorderMime) {
      setError("This browser’s recorder can’t produce MP4/WebM here, so video masking isn’t available in it. Try a current Chrome, Edge, Firefox or Safari.");
      setStatus("error");
      return;
    }
    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
      setError("This browser doesn’t expose canvas recording (captureStream/MediaRecorder), so video masking isn’t available in it.");
      setStatus("error");
      return;
    }
    const start = parseFloat(startText);
    const end = parseFloat(endText);
    const rangeError = validateVideoTimeRange(start, end, source.duration);
    if (rangeError) {
      setError(rangeError);
      return;
    }
    if (mode === "overlay" && !overlayImgRef.current) {
      setError("Choose a replacement overlay image first — or switch back to blur/solid.");
      return;
    }

    const maxSide = scaleLabel === "Original" ? null : parseInt(scaleLabel, 10);
    const outSize = maxSide
      ? fitWithin(source.width, source.height, maxSide, maxSide)
      : { width: source.width, height: source.height };
    canvas.width = outSize.width;
    canvas.height = outSize.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Canvas isn’t available in this browser.");
      return;
    }
    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = outSize.width;
    frameCanvas.height = outSize.height;
    const frameCtx = frameCanvas.getContext("2d");
    const canFilter = supportsCtxFilter(ctx);
    const rectPx = regionToPixels(region, outSize.width, outSize.height);
    const videoBitsPerSecond =
      bitrateLabel === BITRATE_OPTIONS[1] ? 2_500_000 : bitrateLabel === BITRATE_OPTIONS[2] ? 10_000_000 : 5_000_000;

    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: source.file.size,
      imageWidth: source.width,
      imageHeight: source.height,
      outputCount: 1,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      setStatus("error");
      return;
    }

    const token = ++runToken.current;
    cancelRef.current = false;
    setStatus("processing");
    setError(null);
    setNotice(null);
    clearResult();
    setProgress(0);

    const drawFrame = () => {
      ctx.drawImage(video, 0, 0, outSize.width, outSize.height);
      if (!isMaskActiveAt(video.currentTime, start, end)) return;
      if (mode === "blur") {
        if (frameCtx) {
          frameCtx.drawImage(video, 0, 0, outSize.width, outSize.height);
          drawBlurredRegion(ctx, frameCanvas, outSize.width, outSize.height, rectPx, Math.max(1, Math.round(blurPx)), !canFilter);
        }
      } else if (mode === "solid") {
        ctx.fillStyle = color;
        ctx.fillRect(rectPx.x, rectPx.y, rectPx.w, rectPx.h);
      } else if (overlayImgRef.current) {
        const img = overlayImgRef.current;
        const scale = Math.max(rectPx.w / img.naturalWidth, rectPx.h / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, rectPx.x + (rectPx.w - dw) / 2, rectPx.y + (rectPx.h - dh) / 2, dw, dh);
      }
    };

    const seekTo = (time: number) =>
      new Promise<void>((resolve, reject) => {
        if (Math.abs(video.currentTime - time) < 0.05 && video.readyState >= 2) {
          resolve();
          return;
        }
        const timer = window.setTimeout(() => reject(new Error("seek-timeout")), 6000);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.addEventListener("seeked", done, { once: true });
        video.currentTime = time;
      });

    let recorder: MediaRecorder | null = null;
    let raf = 0;
    let audioTrack: MediaStreamTrack | null = null;
    try {
      await seekTo(start);
      if (token !== runToken.current) throw new Error("superseded");
      drawFrame();

      const stream = canvas.captureStream(30);
      audioTrack = await obtainAudioTrack(video);
      if (audioTrack) stream.addTrack(audioTrack);
      recorder = new MediaRecorder(stream, {
        mimeType: recorderMime,
        videoBitsPerSecond,
        audioBitsPerSecond: audioTrack ? 128_000 : undefined,
      });
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size) chunks.push(e.data);
      };
      const stopped = new Promise<void>((resolve) => {
        recorder!.addEventListener("stop", () => resolve(), { once: true });
      });

      recorder.start(250);
      await video.play();
      setPlaying(true);

      await new Promise<void>((resolve, reject) => {
        const tick = () => {
          if (cancelRef.current) {
            reject(Object.assign(new Error("cancelled"), { name: "AbortError" }));
            return;
          }
          if (token !== runToken.current) {
            reject(Object.assign(new Error("superseded"), { name: "AbortError" }));
            return;
          }
          drawFrame();
          const t = video.currentTime;
          const p = videoRangeProgress(t, start, end);
          setProgress((prev) => (Math.abs(prev - p) > 0.002 ? p : prev));
          if (t >= end || video.ended) {
            resolve();
            return;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }).catch(async (err) => {
        // Stop the recorder so `stopped` settles, then rethrow as cancel.
        cancelAnimationFrame(raf);
        try { if (recorder!.state !== "inactive") recorder!.stop(); } catch { /* noop */ }
        await stopped;
        throw err;
      });

      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
      cancelAnimationFrame(raf);
      video.pause();
      setPlaying(false);
      if (token !== runToken.current) {
        void creditSession.refund();
        return;
      }
      if (cancelRef.current) throw Object.assign(new Error("cancelled"), { name: "AbortError" });

      const mime = recorder.mimeType || recorderMime;
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size) throw new Error("The recorder produced an empty file — try a shorter window or a different quality.");
      const ext = extensionForVideoMime(mime);
      const out: VideoResult = {
        blob,
        url: URL.createObjectURL(blob),
        filename: buildVideoOutputFilename(source.file.name, ext),
        mime,
        size: blob.size,
        audioIncluded: Boolean(audioTrack),
      };
      resultRef.current = out;
      setResult(out);
      setProgress(1);
      setStatus("success");
      void creditSession.settle();
      recordHistory({
        tool_type: tool.slug,
        original_filename: source.file.name,
        output_filename: out.filename,
        input_format: source.file.name.split(".").pop()?.toLowerCase() ?? null,
        output_format: ext,
        file_size_before: source.file.size,
        file_size_after: out.size,
      });
    } catch (err) {
      cancelAnimationFrame(raf);
      try { video.pause(); } catch { /* noop */ }
      setPlaying(false);
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* noop */ }
      }
      void creditSession.refund();
      if (token !== runToken.current) return;
      if (err instanceof Error && err.name === "AbortError") {
        setNotice("Recording cancelled — no file was produced and no credits were charged.");
        setStatus("ready");
      } else if (err instanceof Error && err.message === "superseded") {
        setStatus("ready");
      } else {
        setError(
          err instanceof Error && err.message !== "seek-timeout"
            ? err.message
            : "Recording failed in this browser. Try a shorter window, a smaller output size, or a different browser."
        );
        setStatus("error");
      }
    } finally {
      cancelAnimationFrame(raf);
      recorderRef.current = null;
      restoreAudio();
      if (video.paused === false) video.pause();
      setPlaying(false);
    }
  };

  const cancelProcessing = () => {
    cancelRef.current = true;
    videoRef.current?.pause();
    try {
      if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    } catch { /* noop */ }
  };

  const startSec = parseFloat(startText);
  const endSec = parseFloat(endText);
  const rangeError =
    source && Number.isFinite(startSec) && Number.isFinite(endSec)
      ? validateVideoTimeRange(startSec, endSec, source.duration)
      : null;
  const supported = Boolean(recorderMime);

  const numStyle = { ...inputStyle, width: 84, padding: "9px 10px", fontSize: 13.5 } as const;

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      <WorkspaceHeader tool={tool} kicker="Mask a region on your own video — recorded locally, never uploaded" />
      <ErrorBanner message={error} />
      {notice && (
        <p role="status" style={{ marginTop: 16, fontSize: 13.5, fontWeight: 600, color: "var(--ink-2)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: "11px 14px" }}>
          {notice}
        </p>
      )}

      <TwoColumn
        left={
          <>
            <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} aria-label="Video and preview" style={{ display: "grid", gap: 18 }}>
              <UploadZone
                multiple={false}
                accept="video/*,.mp4,.mov,.webm,.m4v,.ogv"
                hint="MP4 / WebM / MOV · stays on your device"
                onFiles={(f) => void onFiles(f)}
                disabled={processing}
              />

              <div style={SURFACE_CARD}>
                <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 14 }}>
                  Preview — drag on the video to place the mask
                </p>
                {source ? (
                  <>
                    <div
                      ref={wrapperRef}
                      onPointerDown={onRegionPointerDown}
                      onPointerMove={onRegionPointerMove}
                      onPointerUp={endRegionDrag}
                      onPointerCancel={endRegionDrag}
                      style={{
                        position: "relative",
                        width: "100%",
                        aspectRatio: `${source.width} / ${source.height}`,
                        maxHeight: 460,
                        marginInline: "auto",
                        background: "#000",
                        borderRadius: 16,
                        overflow: "hidden",
                        touchAction: processing ? "auto" : "none",
                        cursor: processing ? "default" : "crosshair",
                      }}
                    >
                      <video
                        ref={videoRef}
                        src={source.url}
                        playsInline
                        preload="metadata"
                        onTimeUpdate={(e) => setPlaybackTime(e.currentTarget.currentTime)}
                        onPause={() => setPlaying(false)}
                        onPlay={() => setPlaying(true)}
                        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill" }}
                      />
                      <canvas
                        ref={canvasRef}
                        aria-hidden
                        style={{
                          position: "absolute", inset: 0, width: "100%", height: "100%",
                          opacity: processing ? 1 : 0, pointerEvents: "none",
                        }}
                      />
                      {!processing && (
                        <div
                          aria-hidden
                          style={{
                            position: "absolute",
                            left: `${region.x * 100}%`, top: `${region.y * 100}%`,
                            width: `${region.w * 100}%`, height: `${region.h * 100}%`,
                            border: "2px dashed #fff",
                            outline: "1px solid rgba(0,0,0,.45)",
                            borderRadius: 8,
                            background: mode === "blur" ? "rgba(255,255,255,.18)" : mode === "solid" ? color : "rgba(255,255,255,.18)",
                            backdropFilter: mode === "blur" ? "blur(6px)" : undefined,
                            WebkitBackdropFilter: mode === "blur" ? "blur(6px)" : undefined,
                            boxSizing: "border-box",
                          }}
                        />
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => void togglePlay()} disabled={processing} className="btn btn-dark" style={{ padding: "9px 16px", fontSize: 13.5 }} aria-label={playing ? "Pause preview" : "Play preview"}>
                        {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? "Pause" : "Play"}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={source.duration}
                        step={0.1}
                        value={Math.min(playbackTime, source.duration)}
                        onChange={(e) => seekPreview(Number(e.target.value))}
                        disabled={processing}
                        aria-label="Preview position"
                        style={{ flex: 1, minWidth: 140, accentColor: "var(--blue)" }}
                      />
                      <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                        {playbackTime.toFixed(1)}s / {source.duration.toFixed(1)}s · {source.width}×{source.height}
                      </span>
                    </div>
                    <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 10, lineHeight: 1.55 }}>
                      The dashed box is the mask region. During recording the canvas output (left) is what gets saved — the mask applies only inside your time window.
                    </p>
                  </>
                ) : (
                  <div style={{ minHeight: 190, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
                    <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                      <Video size={28} />
                    </span>
                    <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>No video yet</p>
                    <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 320, lineHeight: 1.6 }}>
                      Add a clip, drag the mask over the mark, choose blur/solid/overlay and a time window.
                    </p>
                  </div>
                )}
              </div>

              {result && (
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} style={SURFACE_CARD} aria-label="Result">
                  <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 12 }}>
                    Masked video — ready
                  </p>
                  <video src={result.url} controls playsInline style={{ width: "100%", borderRadius: 14, background: "#000" }} />
                  <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                    <SizesSummary original={source?.file.size ?? result.size} final={result.size} />
                    <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>
                      {result.filename} · {formatBytes(result.size)} · {result.mime.split(";")[0]} ·{" "}
                      {result.audioIncluded ? "audio track included" : "no audio track was exposed by this browser for this clip"}
                    </p>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <button type="button" className="btn btn-blue" style={{ padding: "11px 18px", fontSize: 14 }} onClick={() => downloadBlob(result.blob, result.filename, result.url)}>
                        <Download size={15} /> Download masked video
                      </button>
                      {source && <ShareResultButton originalBytes={source.file.size} finalBytes={result.size} toolTitle="Video watermark masking" />}
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.section>
          </>
        }
        right={
          <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.12 }} style={SURFACE_CARD} aria-label="Mask settings">
            <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Mask settings</p>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 6px", lineHeight: 1.55 }}>
              For videos you own or are authorized to edit. Masking hides pixels under the region — it never reconstructs them, and must not be used on third-party, platform or AI-provenance marks.
            </p>

            {!supported && (
              <p role="alert" style={{ display: "flex", gap: 9, background: "#fdeceb", color: "#b3261e", borderRadius: 12, padding: "11px 13px", fontSize: 13.5, lineHeight: 1.55, marginTop: 10 }}>
                This browser can’t record MP4/WebM with MediaRecorder here, so video masking is unavailable in it. Try a current Chrome, Edge, Firefox or Safari.
              </p>
            )}

            <Field label="Mask region (% of frame)" hint="Drag on the preview, or fine-tune numerically.">
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>Left %<input style={numStyle} value={Math.round(region.x * 100)} inputMode="decimal" aria-label="Region left percent" onChange={(e) => setRegionPct({ x: e.target.value })} /></label>
                <label style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>Top %<input style={numStyle} value={Math.round(region.y * 100)} inputMode="decimal" aria-label="Region top percent" onChange={(e) => setRegionPct({ y: e.target.value })} /></label>
                <label style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>Width %<input style={numStyle} value={Math.round(region.w * 100)} inputMode="decimal" aria-label="Region width percent" onChange={(e) => setRegionPct({ w: e.target.value })} /></label>
                <label style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>Height %<input style={numStyle} value={Math.round(region.h * 100)} inputMode="decimal" aria-label="Region height percent" onChange={(e) => setRegionPct({ h: e.target.value })} /></label>
              </div>
            </Field>

            <Field label="Mask style">
              <Segmented label="Mask style" options={["Blur", "Solid fill", "Overlay image"]} value={mode === "blur" ? "Blur" : mode === "solid" ? "Solid fill" : "Overlay image"} onChange={(v) => { invalidate(); setMode(v === "Blur" ? "blur" : v === "Solid fill" ? "solid" : "overlay"); }} />
              {mode === "blur" && (
                <div style={{ marginTop: 14 }}>
                  <label htmlFor="video-blur" style={{ fontSize: 13, fontWeight: 650 }}>Blur strength — {blurPx}px</label>
                  <input id="video-blur" type="range" min={4} max={80} value={blurPx} onChange={(e) => { invalidate(); setBlurPx(Number(e.target.value)); }} style={{ width: "100%", accentColor: "var(--blue)" }} />
                </div>
              )}
              {mode === "solid" && (
                <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14, fontSize: 13.5, fontWeight: 600 }}>
                  Fill colour <input type="color" value={color} onChange={(e) => { invalidate(); setColor(e.target.value); }} aria-label="Mask fill colour" style={{ width: 52, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "var(--surface)", cursor: "pointer" }} />
                  <span style={{ color: "var(--muted)", fontWeight: 500 }}>{color}</span>
                </label>
              )}
              {mode === "overlay" && (
                <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                  <input type="file" accept="image/*" aria-label="Overlay replacement image" onChange={(e) => void onOverlayFile(e.target.files?.[0])} />
                  {overlayUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={overlayUrl} alt="Overlay replacement preview" style={{ width: 140, height: 84, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />
                  )}
                  <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>Your image covers the region (center-cropped to fill).</p>
                </div>
              )}
            </Field>

            <Field label="Mask time window (seconds)" hint={rangeError ?? "The mask is applied only between start and end; outside the window frames pass through untouched."}>
              <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
                <label style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>From<input style={numStyle} value={startText} inputMode="decimal" aria-label="Mask start seconds" onChange={(e) => { invalidate(); setStartText(e.target.value); }} /></label>
                <label style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>To<input style={numStyle} value={endText} inputMode="decimal" aria-label="Mask end seconds" onChange={(e) => { invalidate(); setEndText(e.target.value); }} /></label>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "9px 14px", fontSize: 13 }}
                  disabled={!source || processing}
                  onClick={() => { if (source) { invalidate(); setStartText("0"); setEndText(source.duration.toFixed(1)); } }}
                >
                  Full clip
                </button>
              </div>
            </Field>

            <Field label="Output size & quality" hint="Recording runs in real time — a 2-minute window takes about 2 minutes. Keep this tab visible while it records.">
              <Segmented label="Output size" options={[...SCALE_OPTIONS]} value={scaleLabel} onChange={(v) => { invalidate(); setScaleLabel(v as (typeof SCALE_OPTIONS)[number]); }} />
              <div style={{ marginTop: 12 }}>
                <Segmented label="Recording quality" options={[...BITRATE_OPTIONS]} value={bitrateLabel} onChange={(v) => { invalidate(); setBitrateLabel(v as (typeof BITRATE_OPTIONS)[number]); }} />
              </div>
              {recorderMime && (
                <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12 }}>
                  This browser will record: <strong style={{ color: "var(--ink-2)" }}>{recorderMime.split(";")[0]}</strong>
                  {recorderMime.includes("mp4") ? " (MP4)" : " (WebM)"}. Audio is included when the browser exposes the clip’s track.
                </p>
              )}
            </Field>

            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, display: "grid", gap: 10 }}>
              {processing ? (
                <>
                  <div role="status" aria-live="polite">
                    <p style={{ fontSize: 14, fontWeight: 650, display: "flex", alignItems: "center", gap: 8 }}>
                      <Loader2 size={16} className="auth-spin" /> Recording masked window… {Math.round(progress * 100)}%
                    </p>
                    <div style={{ height: 8, borderRadius: 999, background: "var(--bg-soft)", marginTop: 10, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${Math.round(progress * 100)}%`, background: "var(--blue)", transition: "width .3s linear" }} />
                    </div>
                  </div>
                  <button type="button" onClick={cancelProcessing} className="btn btn-ghost" style={{ width: "100%", padding: "14px 20px" }}>
                    <Square size={15} /> Cancel recording (no charge)
                  </button>
                </>
              ) : (
                <Magnetic>
                  <button
                    type="button"
                    onClick={() => void run()}
                    disabled={!source || !supported || Boolean(rangeError)}
                    className="btn btn-blue"
                    style={{ width: "100%", padding: "16px 24px" }}
                  >
                    {source ? "Record masked video" : "Add a video to start"}
                  </button>
                </Magnetic>
              )}
              <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: 0 }}>
                Processed locally with canvas + MediaRecorder — the file is never uploaded.
              </p>
            </div>
          </motion.section>
        }
      />
      {creditGate.modal}
    </main>
  );
}
