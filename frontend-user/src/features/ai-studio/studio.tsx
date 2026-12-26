"use client";

import {
  AlertTriangleIcon,
  BookmarkIcon,
  CameraIcon,
  CheckCircle2Icon,
  CircleStopIcon,
  CrownIcon,
  DownloadIcon,
  GaugeIcon,
  ImagesIcon,
  Loader2Icon,
  PauseIcon,
  PlayIcon,
  RefreshCwIcon,
  ScanFaceIcon,
  ShieldCheckIcon,
  ShirtIcon,
  ShoppingBagIcon,
  SparklesIcon,
  TimerIcon,
  Trash2Icon,
  VideoIcon,
  VideoOffIcon,
  WifiOffIcon,
  XIcon,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { createPortal } from "react-dom";

import {
  Badge,
  Button,
  Card,
  cn,
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui";
import {
  aiApi,
  type AiStatus,
  type SavedLook,
  useAiGarments,
  useCreateGarmentOrder,
  useDeleteLook,
  useSavedLooks,
  useSaveLook,
} from "@/lib/ai-tryon";
import { useMe } from "@/lib/auth";
import { type Garment } from "@/lib/tryon";

import {
  type GarmentInput,
  type Phase,
  type StudioDeps,
  StudioSession,
  type StudioState,
} from "./session";
import { GarmentStore, HangerIcon, isSample } from "./store";
import { MarosimVideoPlayer } from "./video-player";

// ------------------------------------------------------------------ real dependencies
/** The official SDK is loaded only when the studio opens (it pulls in livekit-client). */
async function createDeps(modelName: string): Promise<StudioDeps> {
  const sdk = await import("@decartai/sdk");
  const model = sdk.models.realtime(
    modelName as Parameters<typeof sdk.models.realtime>[0],
  );
  return {
    hasSupport: () =>
      typeof window !== "undefined" &&
      window.isSecureContext &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof RTCPeerConnection !== "undefined",
    // Camera constraints come from the model definition (lucy-vton-3.6: 1280×720, ≤30 fps). No microphone.
    getCamera: () =>
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          frameRate: model.fps,
          width: { ideal: model.width },
          height: { ideal: model.height },
        },
      }),
    connect: async ({
      stream,
      image,
      prompt,
      apiKeyProvider,
      onRemoteStream,
      onConnectionChange,
    }) => {
      // apiKeyProvider: the SDK asks our server for a fresh short-lived client token before every dial.
      const client = sdk.createDecartClient({
        apiKeyProvider,
        telemetry: false,
      });
      return client.realtime.connect(stream, {
        model,
        mirror: "auto",
        onRemoteStream,
        onConnectionChange,
        initialState: {
          image,
          ...(prompt ? { prompt: { text: prompt, enhance: false } } : {}),
        },
      });
    },
    api: {
      start: aiApi.start,
      status: aiApi.status,
      token: aiApi.token,
      finish: aiApi.finish,
    },
    fetchImage: async (url) => {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`reference ${res.status}`);
      return res.blob();
    },
    now: () => performance.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (handle) => window.clearTimeout(handle as number),
  };
}

function useStudio(session: StudioSession | null): StudioState {
  const subscribe = useCallback(
    (cb: () => void) => (session ? session.subscribe(cb) : () => undefined),
    [session],
  );
  return useSyncExternalStore(
    subscribe,
    () => session?.snapshot ?? IDLE,
    () => IDLE,
  );
}

const VIDEO_LOADER_NOTES = [
  "MarosimGo AI harakatlaringizni tahlil qilmoqda...",
  "Tanlangan libos qomatingizga moslashtirilmoqda...",
  "Mato burmalari va yorug'lik tabiiy ko'rinishga keltirilmoqda...",
  "Yuzingiz va harakatlaringiz saqlangan holda kadrlar yig'ilmoqda...",
  'Haqiqiy harakatlaringiz bilan video 5–10 daqiqa tayyorlanadi. Sahifani yopsangiz ham video "Saqlangan obrazlar"da paydo bo\'ladi.',
] as const;

const PHOTO_LOADER_NOTES = [
  "Suratingiz tahlil qilinmoqda...",
  "Tanlangan libos qomatingizga moslashtirilmoqda...",
  "Yorug'lik va mato detallari sayqallanmoqda...",
  "Deyarli tayyor! Natija yuklanmoqda...",
] as const;

const IDLE: StudioState = { phase: "idle", metrics: {} };
const ACTIVE: Phase[] = [
  "starting",
  "connecting",
  "processing",
  "live",
  "switching",
  "reconnecting",
];

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Tayyor",
  unsupported: "Qurilma mos emas",
  "requesting-camera": "Kameraga ruxsat so'ralmoqda",
  "camera-denied": "Kameraga ruxsat yo'q",
  "camera-unavailable": "Kamera mavjud emas",
  "camera-ready": "Kamera tayyor · AI o'chiq",
  starting: "Seans ochilmoqda",
  connecting: "AI'ga ulanmoqda",
  processing: "AI qayta ishlamoqda",
  live: "Jonli AI",
  switching: "Kiyim almashtirilmoqda",
  reconnecting: "Qayta ulanmoqda",
  "network-error": "Tarmoq xatosi",
  "provider-error": "AI xizmati xatosi",
  limit: "Cheklov",
  expired: "Seans vaqti tugadi",
  paused: "To'xtatildi",
  finished: "Yakunlandi",
};

function toInput(g: Garment): GarmentInput | null {
  return g.ai_reference_image
    ? {
        id: g.id,
        referenceUrl: g.ai_reference_image,
        prompt: g.ai_prompt ?? "",
      }
    : null;
}

// ------------------------------------------------------------------ video element bound to a MediaStream
function StreamVideo({
  stream,
  mirrored,
  className,
  videoRef,
}: {
  stream?: MediaStream;
  mirrored?: boolean;
  className?: string;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
}) {
  const local = useRef<HTMLVideoElement | null>(null);
  const ref = videoRef ?? local;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream ?? null;
    if (stream) void el.play().catch(() => undefined);
  }, [ref, stream]);
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      className={cn(
        "h-full w-full object-cover",
        mirrored && "-scale-x-100",
        className,
      )}
    />
  );
}

// ------------------------------------------------------------------ studio
export function AiFashionStudio({ status }: { status: AiStatus }) {
  // Jonli (Decart) rejim faqat u sozlanganda; aks holda do'kon + kiyinish xonasi (AI o'chiq bo'lsa ham ko'rinadi).
  if (status.enabled && status.mode === "realtime")
    return <RealtimeAiStudio status={status} />;
  return <SnapshotAiStudio status={status} />;
}

const MODEL_KEY = "mg_tryon_model";

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}

/** CSP connect-src fetch(data:) ga ruxsat bermaydi, shuning uchun data URL qo'lda Blob'ga aylantiriladi. */
function dataUrlToBlob(url: string): Blob {
  const [head, b64] = url.split(",");
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "image/jpeg";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Model rasmi: 1440 px gacha kichraytirilgan JPEG (sessionStorage'ga sig'adi). */
function toModelPhoto(
  src: CanvasImageSource,
  w: number,
  h: number,
  mirror: boolean,
): string {
  const s = Math.min(1, 1440 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * s);
  canvas.height = Math.round(h * s);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    if (mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  }
  return canvas.toDataURL("image/jpeg", 0.9);
}

type Look = {
  url: string;
  videoUrl?: string;
  lookId?: string;
  garment: Garment;
};

/**
 * Do'kon + kiyinish xonasi. Foydalanuvchi bir marta o'z rasmini qo'shadi (yuklaydi yoki kamerada tushadi);
 * shundan keyin kartochkadagi ilgich bosilganda xona chapdan ochiladi va AI kiyimni shu rasmga kiydiradi.
 * Natijalar kiyim bo'yicha eslab qolinadi: qayta bosilsa darhol ko'rinadi. AI o'chiq bo'lsa xona kiyimni
 * katta ko'rsatadi (va AR qatlami bo'lsa, AR kameraga yo'naltiradi).
 */
function SnapshotAiStudio({ status }: { status: AiStatus }) {
  const aiOn = status.enabled;
  const photoLeft = status.quota?.photo_left;
  const videoLeft = status.quota?.video_left;
  const wide = useMedia("(min-width: 1024px)");
  const queryClient = useQueryClient();
  const allAiGarments = useAiGarments(null);

  const [selected, setSelected] = useState<Garment | null>(null);
  const [model, setModel] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(MODEL_KEY);
    } catch {
      return null;
    }
  });
  const [consent, setConsent] = useState(() => model !== null);
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [rendering, setRendering] = useState<{
    garment: Garment;
    mode: "photo" | "video";
  } | null>(null);
  const [renderError, setRenderError] = useState<unknown>(null);
  const [camera, setCamera] = useState<{
    stream: MediaStream;
    purpose: "photo" | "video";
  } | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [recordingSec, setRecordingSec] = useState<number | null>(null);
  const [videoPending, setVideoPending] = useState(false);
  const [buy, setBuy] = useState<{
    garment: Garment;
    lookId: string | null;
  } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const storeRef = useRef<HTMLDivElement | null>(null);
  useWarmFlight(storeRef);
  /** Bosilgan kiyim kartochkadan kiyinish xonasiga uchib boradi (videodagidek). */
  const [flight, setFlight] = useState<{
    src: TexImageSource & { width: number; height: number };
    /** kartochkadagi rasm: joyi uchish boshlanganda o'lchanadi (xona ochilib, kartochkalar surilgandan keyin) */
    from: HTMLElement;
    key: number;
  } | null>(null);
  /** Kiyim xonaga qo'ngach: "Kiydirilmoqda…" skaneri, kiyim yarim shaffofdan to'liq ko'rinishga o'tadi. */
  const [landing, setLanding] = useState(false);
  const flightSeq = useRef(0);

  // /kiyib-korish?garment=<id> dan kelinsa, o'sha kiyim xonada ochiladi.
  // Bir marta, ro'yxat yuklanganda: keyin xona yopilsa, kiyim qayta ochilib qolmaydi.
  const [preselectDone, setPreselectDone] = useState(false);
  if (!preselectDone && allAiGarments.data && typeof window !== "undefined") {
    setPreselectDone(true);
    const preselectedId = new URLSearchParams(window.location.search).get(
      "garment",
    );
    const match = allAiGarments.data.results.find(
      (g) => g.id === preselectedId,
    );
    if (match && !selected) setSelected(match);
  }

  useEffect(
    () => () => camera?.stream.getTracks().forEach((t) => t.stop()),
    [camera],
  );

  const busy = rendering !== null || recordingSec !== null;
  const look = selected ? looks[selected.id] : undefined;

  const remember = (l: Look) => {
    setLooks((prev) => ({ ...prev, [l.garment.id]: l }));
    setOrder((prev) =>
      [l.garment.id, ...prev.filter((id) => id !== l.garment.id)].slice(0, 8),
    );
  };

  const refreshStatus = () =>
    void queryClient.invalidateQueries({ queryKey: ["tryon", "ai", "status"] });

  const renderPhoto = async (garment: Garment, photo: string) => {
    if (!aiOn || photoLeft === 0) return;
    setRendering({ garment, mode: "photo" });
    setRenderError(null);
    try {
      const out = await aiApi.render(dataUrlToBlob(photo), garment.id);
      remember({ url: out.image, lookId: out.look_id, garment });
      void queryClient.invalidateQueries({ queryKey: ["tryon", "looks"] });
    } catch (err) {
      setRenderError(err);
    } finally {
      setRendering(null);
      refreshStatus();
    }
  };

  const pick = (g: Garment, from?: HTMLElement | null) => {
    if (flight || landing) return; // animatsiya tugaguncha
    if (selected?.id === g.id) {
      closeRoom(); // o'sha ilgich qayta bosildi: kiyim yechiladi
      return;
    }
    const img = from?.querySelector("img") ?? null;
    if (img && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFlight({
        src: cutoutOf(img) ?? img,
        from: img,
        key: ++flightSeq.current,
      });
    }
    setSelected(g);
    setRenderError(null);
    if (!looks[g.id] && model && !camera) void renderPhoto(g, model);
  };

  const closeCamera = () => {
    camera?.stream.getTracks().forEach((t) => t.stop());
    setCamera(null);
  };

  const closeRoom = () => {
    closeCamera();
    setSelected(null);
    setRenderError(null);
  };

  const saveModel = (url: string) => {
    setModel(url);
    setLooks({});
    setOrder([]);
    try {
      sessionStorage.setItem(MODEL_KEY, url);
    } catch {
      /* xotira to'la: rasm faqat shu sahifada qoladi */
    }
    if (selected) void renderPhoto(selected, url);
  };

  const openCamera = async (purpose: "photo" | "video") => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1080 },
          height: { ideal: 1440 },
        },
      });
      setCamera({ stream, purpose });
    } catch {
      setCameraError("Kameraga ruxsat berilmadi yoki kamera topilmadi.");
    }
  };

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const url = toModelPhoto(video, video.videoWidth, video.videoHeight, true);
    closeCamera();
    saveModel(url);
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(src);
      saveModel(toModelPhoto(img, img.naturalWidth, img.naturalHeight, false));
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      setCameraError("Rasmni o'qib bo'lmadi. JPG yoki PNG tanlang.");
    };
    img.src = src;
  };

  const recordVideo = async (garment: Garment) => {
    const stream = camera?.stream;
    if (!stream || typeof MediaRecorder === "undefined") return;
    setRenderError(null);
    const mimeType = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
      "video/mp4",
    ].find((m) => MediaRecorder.isTypeSupported(m));
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType } : undefined,
    );
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const recorded = new Promise<Blob>((resolve, reject) => {
      recorder.onerror = () =>
        reject(new Error("Video yozishda xatolik yuz berdi."));
      recorder.onstop = () =>
        resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
    });
    setRecordingSec(4);
    recorder.start(250);
    let left = 4;
    const timer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(timer);
        setRecordingSec(null);
        if (recorder.state !== "inactive") recorder.stop();
      } else {
        setRecordingSec(left);
      }
    }, 1000);

    try {
      const videoBlob = await recorded;
      closeCamera();
      setRendering({ garment, mode: "video" });
      const out = await aiApi.renderVideo(videoBlob, garment.id, (job) => {
        if (!job.preview_url || job.status === "DONE") return;
        // rasm (~20 s) tayyor: darhol ko'rsatamiz, video taxminan bir daqiqadan keyin keladi
        remember({ url: job.preview_url, lookId: job.look_id, garment });
        setVideoPending(true);
        setRendering(null);
      });
      remember({
        url: out.poster_url,
        videoUrl: out.video_url,
        lookId: out.look_id,
        garment,
      });
      void queryClient.invalidateQueries({ queryKey: ["tryon", "looks"] });
    } catch (err) {
      setRenderError(err);
    } finally {
      window.clearInterval(timer);
      setRecordingSec(null);
      setRendering(null);
      setVideoPending(false);
      refreshStatus();
    }
  };

  const tried = order.map((id) => looks[id]).filter(Boolean);

  const roomBody = selected && (
    <div className="flex flex-col gap-3">
      <FittingRoomHeader selected={selected} onClose={closeRoom} />

      <div ref={stageRef} className="relative aspect-[3/4] w-full overflow-hidden rounded-[26px] bg-neutral-950 shadow-[0_30px_70px_-40px_rgb(15_23_42/0.9)] ring-1 ring-white/10">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={
              camera
                ? "camera"
                : look
                  ? `look-${selected.id}-${look.videoUrl ? "v" : "p"}`
                  : model
                    ? "model"
                    : `poster-${selected.id}`
            }
            initial={{ opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0"
          >
            {camera ? (
              <StreamVideo
                stream={camera.stream}
                mirrored
                videoRef={videoRef}
              />
            ) : look?.videoUrl ? (
              <video
                src={look.videoUrl}
                poster={look.url}
                autoPlay
                loop
                muted
                playsInline
                className="h-full w-full object-cover"
              />
            ) : look ? (
              /* eslint-disable-next-line @next/next/no-img-element -- AI natijasi */
              <img
                src={look.url}
                alt={`${selected.name} — sizda`}
                className="h-full w-full object-cover"
              />
            ) : model ? (
              /* eslint-disable-next-line @next/next/no-img-element -- foydalanuvchining o'z rasmi (data URL) */
              <img
                src={model}
                alt="Sizning rasmingiz"
                className={cn(
                  "h-full w-full object-cover transition duration-500",
                  rendering && "scale-105 blur-md brightness-50",
                )}
              />
            ) : (
              <div className="h-full w-full bg-[radial-gradient(90%_70%_at_50%_30%,#ffffff,#f3eee7_70%,#e9e1d6)]">
                {/* eslint-disable-next-line @next/next/no-img-element -- media from the API */}
                <img
                  src={
                    selected.cover_image ?? selected.ai_reference_image ?? ""
                  }
                  alt={selected.name}
                  className={cn(
                    "absolute inset-0 m-auto h-[80%] w-[80%] object-contain mix-blend-multiply",
                    flight
                      ? "opacity-0 transition-none"
                      : landing
                        ? "opacity-45 transition-none"
                        : "opacity-100 transition-opacity duration-[350ms]",
                  )}
                />
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {landing && (
          <div className="mg-scan pointer-events-none absolute inset-0 grid content-end justify-center pb-6 text-sm font-semibold text-stone-800">
            Kiydirilmoqda…
          </div>
        )}

        {/* holat */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
          <span className="inline-flex max-w-[80%] items-center gap-2 truncate rounded-full bg-black/50 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md ring-1 ring-white/15">
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                rendering
                  ? "animate-pulse bg-amber-400"
                  : look
                    ? "bg-emerald-400"
                    : camera
                      ? "bg-sky-400"
                      : "bg-white/50",
              )}
            />
            {rendering
              ? "AI kiydirmoqda..."
              : look
                ? "Sizda shunday ko'rinadi"
                : camera
                  ? camera.purpose === "video"
                    ? "Video uchun tayyor turing"
                    : "To'liq bo'yingiz ko'rinsin"
                  : model
                    ? "Sizning rasmingiz"
                    : "Kiyim"}
          </span>
        </div>

        {/* kiyim belgisi: natija ustida qaysi kiyim ekanligi */}
        {(look || (model && !camera)) && (
          <div className="absolute right-3 bottom-3 size-16 overflow-hidden rounded-2xl bg-white/90 p-1 shadow-lg ring-1 ring-black/5">
            {/* eslint-disable-next-line @next/next/no-img-element -- media from the API */}
            <img
              src={selected.cover_image ?? selected.ai_reference_image ?? ""}
              alt=""
              className="size-full object-contain mix-blend-multiply"
            />
          </div>
        )}

        {rendering && (
          <Busy
            title={
              rendering.mode === "video"
                ? `${rendering.garment.name} — video tayyorlanmoqda`
                : `${rendering.garment.name} kiydirilmoqda`
            }
            note={
              rendering.mode === "video"
                ? VIDEO_LOADER_NOTES
                : PHOTO_LOADER_NOTES
            }
          />
        )}

        {recordingSec !== null && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/25 text-white">
            <span className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-4 py-1.5 text-sm font-bold shadow-lg">
              <span className="size-2.5 animate-pulse rounded-full bg-white" />
              Video yozilmoqda · {recordingSec}s
            </span>
            <p className="rounded-full bg-black/55 px-3 py-1 text-xs">
              Sekin chapga va o&apos;ngga burilib turing
            </p>
          </div>
        )}

        {videoPending && (
          <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md">
              <Loader2Icon className="size-3.5 animate-spin" aria-hidden />{" "}
              Video tayyorlanmoqda (≈1 daqiqa)
            </span>
          </div>
        )}

        {/* kamera boshqaruvi */}
        {camera && recordingSec === null && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 bg-gradient-to-t from-black/75 to-transparent p-4 pt-12">
            <button
              type="button"
              onClick={closeCamera}
              className="rounded-full bg-black/50 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md ring-1 ring-white/20"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={
                camera.purpose === "video"
                  ? () => void recordVideo(selected)
                  : snapPhoto
              }
              aria-label={
                camera.purpose === "video" ? "Video yozish" : "Suratga olish"
              }
              className={cn(
                "grid size-16 place-items-center rounded-full shadow-xl ring-4 ring-white/30 transition active:scale-90",
                camera.purpose === "video"
                  ? "bg-rose-600 text-white"
                  : "bg-white text-neutral-900",
              )}
            >
              {camera.purpose === "video" ? (
                <VideoIcon className="size-7" />
              ) : (
                <CameraIcon className="size-7" />
              )}
            </button>
            <span className="w-[84px]" aria-hidden />
          </div>
        )}

        {/* AI o'chirilgan yoki rasm yo'q: birinchi qadam */}
        {!camera && !look && !rendering && !model && (
          <div className="absolute inset-x-3 bottom-3 rounded-3xl bg-black/65 p-4 text-white shadow-2xl ring-1 ring-white/15 backdrop-blur-xl">
            {aiOn ? (
              <>
                <p className="text-sm font-bold">Rasmingizni qo&apos;shing</p>
                <p className="mt-1 text-xs text-white/75">
                  Bir marta to&apos;liq bo&apos;yli rasmingizni qo&apos;shing —
                  keyin har bir kiyimning ilgichini bossangiz, AI uni sizga
                  kiydiradi.
                </p>
                <label className="mt-3 flex items-start gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-rose-500"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>Rasmim AI yordamida qayta ishlanishiga roziman</span>
                </label>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    disabled={!consent}
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagesIcon /> Rasm yuklash
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-white/30 bg-white/10 text-white"
                    disabled={!consent}
                    onClick={() => void openCamera("photo")}
                  >
                    <CameraIcon /> Suratga olish
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-bold">
                  AI kiyib ko&apos;rish hozircha yoqilmagan
                </p>
                <p className="mt-1 text-xs text-white/75">
                  Kiyimni kolleksiyada ko&apos;rib, buyurtma qilishingiz mumkin.
                </p>
                {selected.tryon_ready && (
                  <Link href="/kiyib-korish" className="mt-3 inline-flex">
                    <Button size="sm">
                      <ShirtIcon /> AR kamerada kiyib ko&apos;rish
                    </Button>
                  </Link>
                )}
              </>
            )}
            {cameraError && (
              <p className="mt-2 text-xs text-rose-300">{cameraError}</p>
            )}
          </div>
        )}

        {/* rasm bor, lekin natija yo'q (limit tugagan yoki xato) */}
        {!camera && !look && !rendering && model && aiOn && (
          <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/70 to-transparent p-4 pt-12">
            <Button
              onClick={() => void renderPhoto(selected, model)}
              disabled={photoLeft === 0}
            >
              <SparklesIcon />{" "}
              {photoLeft === 0 ? "Bu oy rasm limiti tugadi" : "Kiyib ko'rish"}
            </Button>
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {/* amallar */}
      <div className="flex flex-wrap items-center gap-2">
        {!isSample(selected) && (
          <Button
            onClick={() =>
              setBuy({ garment: selected, lookId: look?.lookId ?? null })
            }
          >
            <ShoppingBagIcon /> Sotib olish
          </Button>
        )}
        {look?.lookId && (
          <a
            href={aiApi.downloadUrl(look.lookId)}
            download={`marosimgo-look-${look.lookId.slice(0, 8)}.${look.videoUrl ? "mp4" : "jpg"}`}
            className="glass inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-sm font-semibold"
          >
            <DownloadIcon className="size-4" /> Yuklab olish
          </a>
        )}
        {aiOn &&
          !camera &&
          (status.is_premium ? (
            <button
              type="button"
              disabled={busy || videoLeft === 0}
              onClick={() => void openCamera("video")}
              className="glass inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-sm font-semibold disabled:opacity-50"
            >
              <VideoIcon className="size-4" />{" "}
              {videoLeft === 0
                ? "Video limiti tugadi"
                : `Video · ${videoLeft ?? 0} ta`}
            </button>
          ) : (
            <Link
              href="/obuna"
              className="inline-flex h-10 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 text-sm font-bold text-white"
            >
              <CrownIcon className="size-4" aria-hidden /> Video · Premium
            </Link>
          ))}
      </div>

      {model && aiOn && !camera && (
        <div className="glass flex items-center gap-3 rounded-2xl p-2 pr-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- foydalanuvchining o'z rasmi */}
          <img src={model} alt="" className="size-11 rounded-xl object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold">Sizning rasmingiz</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {photoLeft !== undefined
                ? `Bu oy yana ${photoLeft} ta kiyib ko'rish`
                : "Faqat shu brauzerda saqlanadi"}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            title="Boshqa rasm yuklash"
            aria-label="Boshqa rasm yuklash"
            className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <ImagesIcon className="size-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void openCamera("photo")}
            title="Qayta suratga tushish"
            aria-label="Qayta suratga tushish"
            className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <CameraIcon className="size-4" />
          </button>
        </div>
      )}

      <TriedStrip
        items={tried}
        activeId={look ? selected.id : null}
        disabled={busy}
        onShow={(t) => {
          setSelected(t.garment);
          setRenderError(null);
        }}
      />

      {!!renderError && <ErrorState error={renderError} />}
    </div>
  );

  return (
    <div className={cn("mg-studio flex flex-col gap-6", (flight || landing) && "mg-flying")}>
      <div className="flex items-start gap-6">
        {wide && (
          <AnimatePresence initial={false}>
            {selected && (
              <motion.aside
                key="room"
                aria-label="Kiyinish xonasi"
                // Faqat transform va shaffoflik: eni animatsiya qilinsa, har kadrda butun kolleksiya qayta
                // joylashib, rasmlar qayta chizilardi va uchayotgan kiyim qotardi.
                initial={{ opacity: 0, x: -56 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -56 }}
                transition={{ type: "spring", stiffness: 240, damping: 32 }}
                className="sticky top-4 w-[400px] shrink-0 will-change-transform"
              >
                {roomBody}
              </motion.aside>
            )}
          </AnimatePresence>
        )}
        <div ref={storeRef} className="min-w-0 flex-1">
          <GarmentStore
            selected={selected}
            still={!!flight || landing}
            onTryOn={pick}
            onBuy={(g) =>
              setBuy({ garment: g, lookId: looks[g.id]?.lookId ?? null })
            }
            disabled={busy}
          />
        </div>
      </div>

      {/* telefonda xona pastdan chiqadigan varaq */}
      {!wide &&
        typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {selected && (
              <>
                <motion.div
                  key="room-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={busy ? undefined : closeRoom}
                  className="fixed inset-0 z-[60] bg-black/65"
                />
                <motion.aside
                  key="room-sheet"
                  aria-label="Kiyinish xonasi"
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ type: "spring", stiffness: 300, damping: 34 }}
                  className={cn(
                    "fixed inset-x-0 bottom-0 z-[61] max-h-[94dvh] overflow-y-auto rounded-t-[30px] bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-20px_rgb(0_0_0/0.5)]",
                    (flight || landing) && "mg-flying",
                  )}
                >
                  <div
                    className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border"
                    aria-hidden
                  />
                  <div className="mx-auto max-w-md">{roomBody}</div>
                </motion.aside>
              </>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {status.quota && aiOn && (
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-muted-foreground">
          <span>
            Bu oy: AI video <b>{status.quota.video_left}</b>/
            {status.quota.video_limit} · AI rasm{" "}
            <b>{status.quota.photo_left}</b>/{status.quota.photo_limit}
          </span>
          {!status.is_premium && (
            <Link
              href="/obuna"
              className="font-semibold text-brand underline-offset-2 hover:underline"
            >
              Premium: oyiga 2 ta AI video va 15 ta rasm →
            </Link>
          )}
        </p>
      )}

      {buy && (
        <BuyGarmentModal
          garment={buy.garment}
          lookId={buy.lookId}
          onClose={() => setBuy(null)}
        />
      )}

      {flight && (
        <GarmentFlight
          key={flight.key}
          src={flight.src}
          from={flight.from}
          targetRef={stageRef}
          onDone={() => {
            setFlight(null);
            setLanding(true);
            window.setTimeout(() => setLanding(false), 800);
          }}
        />
      )}

      {aiOn && <SavedLooks isPremium={!!status.is_premium} />}
    </div>
  );
}

const DEFAULT_SIZES = ["S", "M", "L", "XL", "46", "48", "50", "52"];

function BuyGarmentModal({
  garment,
  lookId,
  onClose,
}: {
  garment: Garment;
  lookId: string | null;
  onClose: () => void;
}) {
  const { data: me } = useMe();
  const sizes = garment.sizes.length > 0 ? garment.sizes : DEFAULT_SIZES;
  const colors =
    garment.colors.length > 0 ? garment.colors : [{ name: "Asl rang" }];
  const [size, setSize] = useState(sizes[0] ?? "M");
  const [color, setColor] = useState(colors[0]?.name ?? "");
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState(
    me ? `${me.first_name ?? ""} ${me.last_name ?? ""}`.trim() : "",
  );
  const [customerPhone, setCustomerPhone] = useState(me?.phone_number ?? "");
  const [deliveryType, setDeliveryType] = useState<"DELIVERY" | "PICKUP">(
    "DELIVERY",
  );
  const [deliveryAddress, setDeliveryAddress] = useState(me?.address ?? "");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD">("CASH");
  const [notes, setNotes] = useState("");
  const createOrder = useCreateGarmentOrder();

  const unitPrice = Number(garment.price || 0);
  const totalPrice = unitPrice * quantity;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    createOrder.mutate({
      garment: garment.id,
      look: lookId,
      size,
      color,
      quantity,
      customer_name: customerName.trim(),
      customer_phone: customerPhone.trim(),
      delivery_type: deliveryType,
      delivery_address:
        deliveryType === "DELIVERY" ? deliveryAddress.trim() : "",
      payment_method: paymentMethod,
      notes: notes.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Kiyim sotib olish"
      onClick={onClose}
    >
      <div
        className="glass max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {garment.cover_image && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={garment.cover_image}
                alt={garment.name}
                className="size-16 rounded-2xl bg-white object-contain p-1"
              />
            )}
            <div>
              <h2 className="text-base font-extrabold">{garment.name}</h2>
              <p className="text-xs text-muted-foreground">
                {[garment.brand, garment.material]
                  .filter(Boolean)
                  .join(" · ") || garment.category.name}
              </p>
              <p className="mt-0.5 text-sm font-bold text-brand">
                {unitPrice > 0
                  ? `${Math.round(unitPrice).toLocaleString("uz-UZ")} so'm`
                  : "Kelishilgan narx"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="rounded-full p-1.5 hover:bg-muted"
          >
            <XIcon className="size-5" />
          </button>
        </div>

        {createOrder.isSuccess ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2Icon className="size-12 text-emerald-500" />
            <h3 className="text-lg font-extrabold">
              Buyurtmangiz qabul qilindi!
            </h3>
            <p className="text-sm text-muted-foreground">
              Operatorimiz tez orada <strong>{customerPhone}</strong> raqamiga
              bog&apos;lanib, o&apos;lcham ({size}) va yetkazib berish
              tafsilotlarini tasdiqlaydi.
            </p>
            <Button onClick={onClose}>Yopish</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3.5">
            {/* Razmer */}
            <div>
              <label className="mb-1.5 block text-xs font-bold">
                Razmer tanlang *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {sizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSize(s)}
                    className={cn(
                      "rounded-xl px-3 py-1.5 text-xs font-bold transition",
                      size === s
                        ? "brand-gradient text-white"
                        : "glass text-foreground hover:bg-muted",
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Rang & Soni */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Rang</label>
                <select
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                >
                  {colors.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">
                  Soni (dona)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            {/* Qabul qiluvchi */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">
                  Ism-familiya *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="To'liq ismingiz"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">
                  Telefon raqam *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+998901234567"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            {/* Yetkazib berish & To'lov */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">
                  Yetkazib berish
                </label>
                <select
                  value={deliveryType}
                  onChange={(e) =>
                    setDeliveryType(e.target.value as "DELIVERY" | "PICKUP")
                  }
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                >
                  <option value="DELIVERY">
                    Kuryer ({garment.delivery_days ?? 2} kun ichida)
                  </option>
                  <option value="PICKUP">Do&apos;kondan olib ketish</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">
                  To&apos;lov usuli
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as "CASH" | "CARD")
                  }
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                >
                  <option value="CASH">Naqd (yetkazilganda)</option>
                  <option value="CARD">Karta orqali (Click / Payme)</option>
                </select>
              </div>
            </div>

            {deliveryType === "DELIVERY" && (
              <div>
                <label className="mb-1 block text-xs font-bold">
                  Yetkazib berish manzili *
                </label>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Shahar, tuman, ko'cha, uy raqami"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold">
                Qo&apos;shimcha izoh (bo&apos;y, vazn, o&apos;lcham eslatmasi)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masalan: bo'yim 178 sm, vaznim 75 kg"
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>

            {createOrder.error && <ErrorState error={createOrder.error} />}

            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <div>
                <p className="text-[11px] text-muted-foreground">
                  Jami to&apos;lov:
                </p>
                <p className="text-base font-extrabold">
                  {totalPrice > 0
                    ? `${Math.round(totalPrice).toLocaleString("uz-UZ")} so'm`
                    : "Kelishilgan narx"}
                </p>
              </div>
              <Button type="submit" size="lg" loading={createOrder.isPending}>
                <ShoppingBagIcon /> Buyurtmani tasdiqlash
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function RealtimeAiStudio({ status }: { status: AiStatus }) {
  const [session, setSession] = useState<StudioSession | null>(null);
  const [consent, setConsent] = useState(false);
  const state = useStudio(session);
  const remoteRef = useRef<HTMLVideoElement | null>(null);
  const [selected, setSelected] = useState<Garment | null>(null);
  const [capture, setCapture] = useState<{ blob: Blob; url: string } | null>(
    null,
  );
  const [buyGarment, setBuyGarment] = useState<Garment | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const saveLook = useSaveLook();

  const active = ACTIVE.includes(state.phase);

  // Leaving the page: end the AI session and release the camera.
  useEffect(() => () => void session?.close(), [session]);

  // Hidden tab / locked phone: stop generating (it is billed per second) — the user can resume.
  useEffect(() => {
    if (!session) return;
    const onHide = () => {
      if (
        document.visibilityState === "hidden" &&
        ACTIVE.includes(session.snapshot.phase)
      )
        void session.end("PAGE_HIDDEN");
    };
    const onPageHide = () => void session.close();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [session]);

  // Countdown of the server-side session budget.
  useEffect(() => {
    if (!state.expiresAt || !active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.expiresAt, active]);

  const open = async () => {
    const studio = session ?? new StudioSession(await createDeps(status.model));
    if (!session) setSession(studio);
    await studio.openCamera();
  };

  const startAi = async (garment: Garment | null) => {
    const input = garment && toInput(garment);
    if (!session || !input) return;
    await session.start(input);
  };

  const pick = (garment: Garment) => {
    setSelected(garment);
    const input = toInput(garment);
    if (
      session &&
      input &&
      ["live", "switching", "processing"].includes(state.phase)
    )
      void session.switchGarment(input);
  };

  const takeShot = async () => {
    const video = remoteRef.current;
    if (!video || state.phase !== "live" || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0); // the AI result frame, as delivered by Decart
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/jpeg", 0.92),
    );
    if (blob) setCapture({ blob, url: URL.createObjectURL(blob) });
  };

  const discardShot = () => {
    if (capture) URL.revokeObjectURL(capture.url);
    setCapture(null);
    saveLook.reset();
  };

  const secondsLeft =
    state.expiresAt && active
      ? Math.max(0, Math.round((state.expiresAt - now) / 1000))
      : null;
  const showRemote =
    !!state.remoteStream &&
    ["live", "switching", "reconnecting"].includes(state.phase);

  return (
    <div className="flex flex-col gap-4">
      {/* -------------------------------------------------- stage */}
      <section
        aria-label="Jonli AI kiyib ko'rish"
        className="relative overflow-hidden rounded-3xl bg-neutral-950 shadow-[0_30px_80px_-40px_rgb(15_23_42/0.8)] ring-1 ring-white/10"
      >
        <div className="relative aspect-[3/4] w-full sm:aspect-video">
          {/* The AI stream is the result. The raw camera is shown only before AI starts, and labelled as such. */}
          {showRemote ? (
            <StreamVideo stream={state.remoteStream} videoRef={remoteRef} />
          ) : state.localStream ? (
            <StreamVideo
              stream={state.localStream}
              mirrored
              className={cn(
                "transition",
                active && "scale-105 blur-md brightness-50",
              )}
            />
          ) : (
            <div className="brand-gradient absolute inset-0 opacity-30" />
          )}

          {/* top bar */}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md ring-1 ring-white/15"
            >
              <span
                className={cn(
                  "size-2 rounded-full",
                  state.phase === "live"
                    ? "animate-pulse bg-emerald-400"
                    : active
                      ? "animate-pulse bg-amber-400"
                      : "bg-white/50",
                )}
              />
              {PHASE_LABEL[state.phase]}
              {state.localStream && !showRemote && !active && (
                <span className="text-white/60">(oddiy kamera, AI emas)</span>
              )}
            </span>
            <div className="flex items-center gap-2">
              {state.metrics.fps !== undefined && showRemote && (
                <span className="hidden items-center gap-1 rounded-full bg-black/45 px-2.5 py-1.5 text-[11px] font-medium text-white/85 backdrop-blur-md sm:inline-flex">
                  <GaugeIcon className="size-3.5" />
                  {state.metrics.fps} fps
                  {state.metrics.glass_to_glass_ms !== undefined &&
                    ` · ${state.metrics.glass_to_glass_ms} ms`}
                </span>
              )}
              {secondsLeft !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md">
                  <TimerIcon className="size-3.5" />
                  {Math.floor(secondsLeft / 60)}:
                  {String(secondsLeft % 60).padStart(2, "0")}
                </span>
              )}
            </div>
          </div>

          {/* phase overlays */}
          <AnimatePresence mode="wait">
            <StageOverlay
              key={state.phase}
              state={state}
              status={status}
              consent={consent}
              setConsent={setConsent}
              selected={selected}
              onOpen={open}
              onStart={() => startAi(selected)}
            />
          </AnimatePresence>

          {/* bottom controls */}
          {(active || state.phase === "camera-ready") && (
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-black/70 to-transparent p-4 pt-10">
              {state.phase === "camera-ready" ? (
                <Button
                  size="lg"
                  onClick={() => startAi(selected)}
                  disabled={!selected}
                >
                  <SparklesIcon />
                  {selected
                    ? "AI bilan kiyib ko'rish"
                    : "Kolleksiyadan kiyim tanlang"}
                </Button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={takeShot}
                    disabled={state.phase !== "live"}
                    aria-label="Kadrni olish"
                    className="inline-flex size-16 items-center justify-center rounded-full bg-white text-neutral-900 shadow-xl ring-4 ring-white/30 transition active:scale-95 disabled:opacity-40"
                  >
                    <CameraIcon className="size-7" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void session?.end("USER")}
                    aria-label="Seansni yakunlash"
                    className="absolute right-4 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md ring-1 ring-white/20 transition hover:bg-black/70"
                  >
                    <CircleStopIcon className="size-4" /> Yakunlash
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {state.message && ["live", "camera-ready"].includes(state.phase) && (
        <p role="alert" className="text-sm text-amber-600 dark:text-amber-400">
          {state.message}
        </p>
      )}

      {/* -------------------------------------------------- kolleksiya */}
      <GarmentStore
        selected={selected}
        onTryOn={pick}
        onBuy={setBuyGarment}
        disabled={state.phase === "starting" || state.phase === "connecting"}
      />
      {buyGarment && (
        <BuyGarmentModal
          garment={buyGarment}
          lookId={null}
          onClose={() => setBuyGarment(null)}
        />
      )}

      {/* -------------------------------------------------- saved looks */}
      <SavedLooks />

      {/* -------------------------------------------------- capture preview */}
      <AnimatePresence>
        {capture && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label="Olingan kadr"
          >
            <motion.div
              initial={{ y: 30, scale: 0.97 }}
              animate={{ y: 0, scale: 1 }}
              className="glass w-full max-w-md overflow-hidden rounded-3xl"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL */}
              <img
                src={capture.url}
                alt="AI natijasidan olingan kadr"
                className="max-h-[60vh] w-full object-contain bg-black"
              />
              <div className="flex flex-col gap-3 p-4">
                <p className="text-sm text-muted-foreground">
                  {
                    "Kadr faqat siz «Saqlash»ni bossangiz hisobingizga yuklanadi va faqat sizga ko'rinadi."
                  }
                </p>
                {saveLook.error && <ErrorState error={saveLook.error} />}
                {saveLook.isSuccess ? (
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="success">Saqlandi</Badge>
                    <Button variant="outline" onClick={discardShot}>
                      Yopish
                    </Button>
                  </div>
                ) : (
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={discardShot}>
                      Bekor qilish
                    </Button>
                    <Button
                      loading={saveLook.isPending}
                      onClick={() =>
                        saveLook.mutate({
                          image: capture.blob,
                          garment: state.garmentId ?? null,
                          session: state.sessionId ?? null,
                        })
                      }
                    >
                      <BookmarkIcon /> Saqlash
                    </Button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ------------------------------------------------------------------ overlays per phase
function Panel({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="absolute inset-0 flex items-center justify-center p-5"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white/10 p-5 text-center text-white shadow-2xl ring-1 ring-white/20 backdrop-blur-xl">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-white/15 [&_svg]:size-6">
          {icon}
        </div>
        <h2 className="text-lg font-bold">{title}</h2>
        <div className="mt-2 space-y-3 text-sm text-white/80">{children}</div>
      </div>
    </motion.div>
  );
}

function Busy({
  title,
  note,
}: {
  title: string;
  note?: string | readonly string[];
}) {
  const notes = useMemo(
    () => (Array.isArray(note) ? note : note ? [note] : []),
    [note],
  );
  const [idx, setIdx] = useState(0);
  const [shownNote, setShownNote] = useState(note);
  if (note !== shownNote) {
    setShownNote(note);
    setIdx(0);
  }

  useEffect(() => {
    if (notes.length <= 1) return;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % notes.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [notes]);

  const currentNote = notes[idx];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45 px-4 text-white backdrop-blur-[2px]"
    >
      <Loader2Icon className="size-9 animate-spin" />
      <p className="text-center text-base font-semibold">{title}</p>
      {currentNote && (
        <div className="min-h-8 max-w-xs text-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={`${idx}-${currentNote}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.3 }}
              className="text-xs text-white/80"
            >
              {currentNote}
            </motion.p>
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );
}

function StageOverlay({
  state,
  status,
  consent,
  setConsent,
  selected,
  onOpen,
  onStart,
}: {
  state: StudioState;
  status: AiStatus;
  consent: boolean;
  setConsent: (v: boolean) => void;
  selected: Garment | null;
  onOpen: () => void;
  onStart: () => void;
}) {
  const retry = (
    <Button
      variant="outline"
      className="border-white/30 bg-white/15 text-white"
      onClick={onStart}
      disabled={!selected}
    >
      <RefreshCwIcon /> Qayta urinish
    </Button>
  );
  switch (state.phase) {
    case "idle":
      return (
        <Panel icon={<ShieldCheckIcon />} title="MarosimGo AI Fashion Studio">
          <p>
            Kamerangiz tasviri jonli ravishda AI xizmatiga (Decart) yuboriladi
            va siz tanlagan kiyimda qaytariladi. Video serverlarimizda
            saqlanmaydi; kadr faqat siz «Saqlash»ni bossangiz saqlanadi.
          </p>
          <p className="text-xs text-white/60">
            Bugun: {Math.floor(status.seconds_left_today / 60)} daqiqa ·{" "}
            {status.sessions_left_today} ta seans qoldi.
            {" Bir seans ko'pi bilan "}
            {Math.round(status.max_session_seconds / 60)} daqiqa.
          </p>
          <label className="flex items-start gap-2 text-left text-white">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-blue-500"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>Kamera va AI qayta ishlashga roziman</span>
          </label>
          <Button
            size="lg"
            className="w-full"
            disabled={!consent}
            onClick={onOpen}
          >
            <CameraIcon /> Kamerani yoqish
          </Button>
        </Panel>
      );
    case "requesting-camera":
      return (
        <Busy
          title="Kameraga ruxsat so'ralmoqda"
          note="Brauzer oynasida «Ruxsat berish»ni bosing."
        />
      );
    case "unsupported":
      return (
        <Panel icon={<VideoOffIcon />} title="Bu qurilmada ishlamaydi">
          <p>
            {state.message}{" "}
            {
              "Chrome, Safari (iOS 16+) yoki Edge'ning yangi versiyasidan HTTPS orqali foydalaning."
            }
          </p>
        </Panel>
      );
    case "camera-denied":
      return (
        <Panel icon={<VideoOffIcon />} title="Kameraga ruxsat berilmadi">
          <p>
            {
              "Manzil satridagi qulf belgisi → «Kamera» → «Ruxsat berish», so'ng qayta urinib ko'ring."
            }
          </p>
          <Button
            variant="outline"
            className="border-white/30 bg-white/15 text-white"
            onClick={onOpen}
          >
            <RefreshCwIcon /> Qayta urinish
          </Button>
        </Panel>
      );
    case "camera-unavailable":
      return (
        <Panel icon={<VideoOffIcon />} title="Kamera mavjud emas">
          <p>{state.message}</p>
          <Button
            variant="outline"
            className="border-white/30 bg-white/15 text-white"
            onClick={onOpen}
          >
            <RefreshCwIcon /> Qayta urinish
          </Button>
        </Panel>
      );
    case "starting":
      return <Busy title="Seans ochilmoqda" />;
    case "connecting":
      return (
        <Busy
          title="AI'ga ulanmoqda"
          note="Xavfsiz WebRTC ulanishi o'rnatilmoqda."
        />
      );
    case "processing":
      return (
        <Busy
          title="AI qayta ishlamoqda"
          note="Birinchi kadr tayyorlanmoqda. Kameraga to'liq ko'rining."
        />
      );
    case "switching":
      return (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute bottom-28 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md"
        >
          <Loader2Icon className="mr-2 inline size-4 animate-spin" /> Kiyim
          almashtirilmoqda
        </motion.div>
      );
    case "reconnecting":
      return (
        <Busy
          title="Qayta ulanmoqda"
          note="Aloqa beqaror. Avtomatik qayta ulanmoqda."
        />
      );
    case "network-error":
      return (
        <Panel icon={<WifiOffIcon />} title="Tarmoq xatosi">
          <p>
            {state.message ?? "Aloqa uzildi."} Kamida 4 Mbit/s barqaror internet
            kerak.
          </p>
          {retry}
        </Panel>
      );
    case "provider-error":
      return (
        <Panel icon={<AlertTriangleIcon />} title="AI xizmati xatosi">
          <p>{state.message}</p>
          {retry}
        </Panel>
      );
    case "limit":
      return (
        <Panel icon={<TimerIcon />} title="Hozircha mavjud emas">
          <p>{state.message}</p>
        </Panel>
      );
    case "expired":
      return (
        <Panel icon={<TimerIcon />} title="Seans vaqti tugadi">
          <p>Xarajatni nazorat qilish uchun har bir seans vaqti cheklangan.</p>
          {retry}
        </Panel>
      );
    case "paused":
      return (
        <Panel icon={<PauseIcon />} title="To'xtatildi">
          <p>{"Sahifa fonga o'tgani uchun AI to'xtatildi."}</p>
          <Button
            variant="outline"
            className="border-white/30 bg-white/15 text-white"
            onClick={onStart}
            disabled={!selected}
          >
            <SparklesIcon /> Davom ettirish
          </Button>
        </Panel>
      );
    case "finished":
      return (
        <Panel icon={<ScanFaceIcon />} title="Seans yakunlandi">
          <p>{"Kamera o'chirildi."}</p>
          <Button
            variant="outline"
            className="border-white/30 bg-white/15 text-white"
            onClick={onOpen}
          >
            <CameraIcon /> Kamerani qayta yoqish
          </Button>
        </Panel>
      );
    default:
      return null;
  }
}

// ------------------------------------------------------------------ fitting room
/** Oq fonli kiyim rasmidan fonni qirqib olish natijalari (rasm manzili bo'yicha). */
const cutouts = new Map<string, HTMLCanvasElement>();

/**
 * Kiyimning oq fonini shaffof qiladi: rasm chetlaridan boshlab faqat chetga tutashgan oq piksellar
 * olib tashlanadi (oq ko'ylak yoki yoqa ichkarida bo'lgani uchun saqlanib qoladi). Rasm bir xil
 * manzildan (/media) keladi, shuning uchun canvas "ifloslanmaydi"; xato bo'lsa null qaytadi.
 * Natija canvas'ning o'zi (PNG'ga kodlanmaydi) — u to'g'ridan-to'g'ri WebGL teksturasiga yuklanadi.
 */
function cutoutOf(img: HTMLImageElement): HTMLCanvasElement | null {
  if (!img.complete || !img.naturalWidth) return null;
  const key = img.currentSrc || img.src;
  const hit = cutouts.get(key);
  if (hit) return hit;
  try {
    const k = Math.min(1, 560 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const p = data.data;
    const n = w * h;
    const lo = new Uint8Array(n); // eng kichik kanal
    const near = new Uint8Array(n); // oqqa yaqin (fon bo'lishi mumkin)
    for (let i = 0; i < n; i++) {
      const r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2];
      lo[i] = Math.min(r, g, b);
      near[i] = lo[i] > 244 && Math.max(r, g, b) - lo[i] < 16 ? 1 : 0;
    }
    const bg = new Uint8Array(n);
    const flood = (seeds: number[], ok: (i: number) => boolean, mark: Uint8Array, value: number) => {
      const stack = seeds;
      const got: number[] = [];
      while (stack.length) {
        const i = stack.pop() as number;
        if (mark[i] || !ok(i)) continue;
        mark[i] = value;
        got.push(i);
        const x = i % w;
        if (x > 0) stack.push(i - 1);
        if (x < w - 1) stack.push(i + 1);
        if (i >= w) stack.push(i - w);
        if (i < n - w) stack.push(i + w);
      }
      return got;
    };
    // 1) chetga tutashgan oq — fon
    const seeds: number[] = [];
    for (let x = 0; x < w; x++) seeds.push(x, n - w + x);
    for (let y = 0; y < h; y++) seeds.push(y * w, y * w + w - 1);
    flood(seeds, (i) => near[i] === 1, bg, 1);
    // 2) yopiq, toza oq dog'lar (oyoqlar yoki qo'l orasida qolgan fon); kiyimdagi yaltiroq joylar bunchalik tekis oq emas
    const seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (seen[i] || bg[i] || lo[i] < 251) continue;
      const blob = flood([i], (j) => !bg[j] && lo[j] >= 251, seen, 1);
      if (blob.length < 300) continue;
      let sum = 0;
      for (const j of blob) sum += p[j * 4] + p[j * 4 + 1] + p[j * 4 + 2];
      if (sum / (blob.length * 3) >= 253.5) for (const j of blob) bg[j] = 1;
    }
    // 3) chekka: fonga tegib turgan 1 px olib tashlanadi, keyingisi yarim shaffof (oq hoshiya qolmaydi)
    const touches = (i: number, m: Uint8Array) => {
      const x = i % w;
      return (x > 0 && m[i - 1] === 1) || (x < w - 1 && m[i + 1] === 1) || (i >= w && m[i - w] === 1) || (i < n - w && m[i + w] === 1);
    };
    const edge = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!bg[i] && touches(i, bg)) edge[i] = 1;
    for (let i = 0; i < n; i++) {
      if (bg[i] || edge[i]) p[i * 4 + 3] = 0;
      else if (touches(i, edge)) p[i * 4 + 3] = 140;
    }
    ctx.putImageData(data, 0, 0);
    cutouts.set(key, canvas);
    return canvas;
  } catch {
    return null;
  }
}

const onIdle = (fn: () => void): (() => void) => {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 200);
  return () => window.clearTimeout(id);
};

/**
 * Do'kondagi rasmlarning fonini brauzer bo'sh turgan paytda, bittadan, oldindan qirqib qo'yadi va
 * WebGL'ni tayyorlab qo'yadi — ilgich bosilganda og'ir ish qolmaydi, animatsiya qotmaydi.
 */
function useWarmFlight(rootRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    let stop = onIdle(() => clothGL());
    let rest = 0;
    const step = () => {
      const imgs = rootRef.current?.querySelectorAll("img") ?? [];
      const next = Array.from(imgs).find(
        (im) => im.complete && im.naturalWidth && !cutouts.has(im.currentSrc || im.src),
      );
      if (next) {
        cutoutOf(next);
        stop = onIdle(step);
      } else {
        rest = window.setTimeout(() => (stop = onIdle(step)), 1500); // yangi rasmlar yuklanishini kutadi
      }
    };
    const first = window.setTimeout(() => (stop = onIdle(step)), 300);
    return () => {
      stop();
      window.clearTimeout(first);
      window.clearTimeout(rest);
    };
  }, [rootRef]);
}

type Box = { left: number; top: number; width: number; height: number };

/** object-contain: rasm qutida qayerga chizilsa, o'sha to'rtburchak. */
function fitBox(box: Box, aspect: number): Box {
  if (!aspect || !Number.isFinite(aspect)) return box;
  if (aspect > box.width / box.height) {
    const height = box.width / aspect;
    return { left: box.left, top: box.top + (box.height - height) / 2, width: box.width, height };
  }
  const width = box.height * aspect;
  return { left: box.left + (box.width - width) / 2, top: box.top, width, height: box.height };
}

const CLOTH_VS =
  "attribute vec2 p,u;attribute float s;uniform vec2 r;varying vec2 v;varying float l;" +
  "void main(){v=u;l=s;gl_Position=vec4(p/r*vec2(2,-2)+vec2(-1,1),0,1);}";
const CLOTH_FS =
  "precision mediump float;uniform sampler2D t;varying vec2 v;varying float l;" +
  "void main(){vec4 c=texture2D(t,v);gl_FragColor=vec4(c.rgb*l,c.a);}";

const NX = 20;
const NY = 30;

type ClothGL = {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  count: number;
  res: WebGLUniformLocation | null;
  tex: WebGLTexture | null;
};
let cloth: ClothGL | null | undefined;

/**
 * Bitta WebGL canvas butun sahifa uchun: shaderlar bir marta kompilyatsiya qilinadi, to'r indekslari
 * bir marta yuklanadi. Kontekst hech qachon ataylab yo'qotilmaydi (StrictMode'da ham xavfsiz).
 */
function clothGL(): ClothGL | null {
  if (cloth !== undefined && !cloth?.gl.isContextLost()) return cloth;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "pointer-events-none fixed top-0 left-0 z-[80]";
  canvas.style.display = "none";
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl) return (cloth = null);
  const shader = (type: number, code: string) => {
    const sh = gl.createShader(type) as WebGLShader;
    gl.shaderSource(sh, code);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram() as WebGLProgram;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, CLOTH_VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, CLOTH_FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const ids: number[] = [];
  for (let y = 0; y < NY; y++)
    for (let x = 0; x < NX; x++) {
      const a = y * (NX + 1) + x;
      const b = a + NX + 1;
      ids.push(a, a + 1, b, a + 1, b + 1, b);
    }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ids), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, (NX + 1) * (NY + 1) * 5 * 4, gl.DYNAMIC_DRAW);
  for (const [name, size, offset] of [
    ["p", 2, 0],
    ["u", 2, 8],
    ["s", 1, 16],
  ] as const) {
    const at = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 20, offset);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return (cloth = { canvas, gl, count: ids.length, res: gl.getUniformLocation(prog, "r"), tex });
}

/**
 * Kiyim matodek uchadi (WebGL to'r, 20×30): avval ko'tariladi, keyin yoy bo'ylab buralib, to'lqinlanib
 * kiyinish xonasidagi joyiga tushadi; pastki qismi yuqorisidan biroz kechikadi. Nishon har kadrda qayta
 * o'lchanadi, xona hali ochilayotgan bo'lsa ham kiyim aynan joyiga tushadi. WebGL bo'lmasa darhol tugaydi.
 */
function GarmentFlight({
  src,
  from,
  targetRef,
  onDone,
}: {
  src: TexImageSource & { width: number; height: number };
  from: HTMLElement;
  targetRef: React.RefObject<HTMLDivElement | null>;
  onDone: () => void;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const c = clothGL();
    if (!c) {
      done.current();
      return;
    }
    const { canvas: fx, gl } = c;
    const DUR = 1600;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(2 - 2 * v, 3) / 2);
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    let raf = 0;

    const aspect = src.width / src.height;
    const start = fitBox(from.getBoundingClientRect(), aspect);
    // Canvas butun ekran emas, faqat uchish yo'li (boshlanish + xona + yoy uchun zaxira): har kadrda
    // birlashtiriladigan maydon kichik bo'ladi, sahifa qanchalik murakkab bo'lmasin, animatsiya silliq.
    const room = targetRef.current?.getBoundingClientRect();
    const pad = 150;
    const bx0 = Math.max(0, Math.min(start.left, room && room.width > 40 ? room.left - 60 : start.left) - pad);
    const by0 = Math.max(0, Math.min(start.top, room && room.width > 40 ? room.top : start.top - 160) - pad);
    const bx1 = Math.min(window.innerWidth, Math.max(start.left + start.width, room && room.width > 40 ? room.right : 0) + pad);
    const by1 = Math.min(window.innerHeight, Math.max(start.top + start.height, room && room.width > 40 ? room.bottom : 0) + pad);
    const W = Math.max(1, bx1 - bx0);
    const H = Math.max(1, by1 - by0);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (fx.width !== Math.round(W * dpr) || fx.height !== Math.round(H * dpr)) {
      fx.width = Math.round(W * dpr);
      fx.height = Math.round(H * dpr);
    }
    fx.style.width = `${W}px`;
    fx.style.height = `${H}px`;
    fx.style.transform = `translate(${bx0}px, ${by0}px)`;
    if (!fx.isConnected) document.body.appendChild(fx);
    fx.style.display = "block";
    gl.viewport(0, 0, fx.width, fx.height);
    gl.uniform2f(c.res, W, H);
    gl.bindTexture(gl.TEXTURE_2D, c.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const V = new Float32Array((NX + 1) * (NY + 1) * 5);
    // Vaqt kadrlar bo'yicha yig'iladi, bir kadrda ko'pi bilan 34 ms: brauzer bir lahza band bo'lsa,
    // kiyim sakrab ketmaydi — harakat uzilmasdan davom etadi.
    let prev = 0;
    let elapsed = 0;
    let to: Box = { ...start, top: start.top - 160 };

    const frame = (now: number) => {
      elapsed += prev ? Math.min(now - prev, 34) : 0;
      prev = now;
      const T = clamp(elapsed / DUR);
      // Nishon: xona ochilib bo'lgach o'zgarmaydi, shuning uchun oxirgi chorakda o'lchash to'xtatiladi.
      if (T < 0.75) {
        const r = targetRef.current?.getBoundingClientRect();
        if (r && r.width > 40)
          to = fitBox({ left: r.left + r.width * 0.1, top: r.top + r.height * 0.1, width: r.width * 0.8, height: r.height * 0.8 }, aspect);
      }
      const lift = ease(clamp(T / 0.22));
      const move = clamp((T - 0.2) / 0.8);
      const sc = 1 + 0.16 * lift;
      let i = 0;
      for (let y = 0; y <= NY; y++) {
        const v = y / NY;
        const pr = ease(clamp((move - v * 0.28) / 0.72));
        const arc = Math.sin(Math.PI * pr);
        const w = mix(start.width * sc, to.width, pr) * (1 - 0.45 * arc);
        const h = mix(start.height * sc, to.height, pr) * (1 - 0.3 * arc);
        const cx = mix(start.left + start.width / 2, to.left + to.width / 2, pr) + Math.sin(v * 5 + pr * 6) * 38 * arc;
        const cy = mix(start.top + start.height / 2 - 14 * lift, to.top + to.height / 2, pr) - 90 * arc;
        const twist = arc * (1.2 + v * 3.2);
        const cos = Math.cos(twist);
        const sin = Math.sin(twist) * 0.35;
        const shade = 1 - 0.4 * Math.abs(Math.sin(twist));
        for (let x = 0; x <= NX; x++) {
          const u = x / NX;
          const dx = (u - 0.5) * w;
          V[i++] = cx + dx * cos - bx0;
          V[i++] = cy + (v - 0.5) * h + dx * sin + Math.sin(u * 9 + T * 18) * 7 * arc - by0;
          V[i++] = u;
          V[i++] = v;
          V[i++] = shade + Math.sin(u * 14 + v * 8) * 0.18 * arc;
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, V);
      gl.drawElements(gl.TRIANGLES, c.count, gl.UNSIGNED_SHORT, 0);
      if (T < 1) raf = requestAnimationFrame(frame);
      else done.current();
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      gl.clear(gl.COLOR_BUFFER_BIT);
      fx.style.display = "none";
    };
  }, [src, from, targetRef]);

  return null;
}

function FittingRoomHeader({
  selected,
  onClose,
}: {
  selected: Garment | null;
  onClose?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="brand-gradient grid size-9 shrink-0 place-items-center rounded-full text-white shadow-[0_8px_20px_-8px_rgb(190_18_60/0.8)]">
          <HangerIcon className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg leading-tight font-extrabold tracking-tight">
            Kiyinish xonasi
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {selected ? selected.name : "Kiyim tanlanmagan"}
          </p>
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Kiyinish xonasini tozalash"
          title="Tozalash"
          className="glass grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:text-foreground active:scale-90"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}

function TriedStrip<
  T extends { garment: Garment; url: string; videoUrl?: string },
>({
  items,
  activeId,
  disabled,
  onShow,
}: {
  items: T[];
  activeId: string | null;
  disabled: boolean;
  onShow: (item: T) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-muted-foreground">
        Kiyib ko&apos;rilganlar
      </p>
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const active = t.garment.id === activeId;
            return (
              <motion.li
                key={t.garment.id}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
              >
                <button
                  type="button"
                  onClick={() => onShow(t)}
                  disabled={disabled}
                  aria-pressed={active}
                  aria-label={`${t.garment.name} natijasini ko'rsatish`}
                  title={t.garment.name}
                  className={cn(
                    "relative block size-16 overflow-hidden rounded-2xl bg-white ring-2 transition active:scale-95 disabled:opacity-50 dark:bg-[#161214]",
                    active
                      ? "ring-brand"
                      : "ring-transparent hover:ring-border",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- media from the API */}
                  <img
                    src={t.garment.cover_image ?? t.url}
                    alt=""
                    className="size-full object-contain p-1.5"
                  />
                  {t.videoUrl && (
                    <span className="brand-gradient absolute right-1 bottom-1 grid size-4 place-items-center rounded-full text-white">
                      <PlayIcon className="size-2.5 fill-current" />
                    </span>
                  )}
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ saved looks
function SavedLooks({ isPremium = false }: { isPremium?: boolean }) {
  const looks = useSavedLooks();
  const remove = useDeleteLook();
  const [activeLook, setActiveLook] = useState<SavedLook | null>(null);
  const rows = looks.data?.results ?? [];

  useEffect(() => {
    if (!activeLook) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveLook(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [activeLook]);

  return (
    <>
      <Card className="flex flex-col gap-3 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <ImagesIcon className="size-4" /> Saqlangan obrazlarim
          </h2>
          <span className="text-[11px] text-muted-foreground">
            {isPremium
              ? "Premium · logosiz yuklab olish"
              : "Yuklab olishda MarosimGo logosi"}
          </span>
        </div>
        {looks.error ? (
          <ErrorState error={looks.error} onRetry={() => looks.refetch()} />
        ) : looks.isPending ? (
          <Skeleton className="h-32 w-full rounded-2xl" />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Hali saqlangan obraz yo'q"
            description="Rasm yoki video kiyib ko'rganingizda natijalar avtomatik shu yerda saqlanadi."
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {rows.map((look) => (
              <li
                key={look.id}
                className="group relative overflow-hidden rounded-2xl bg-black"
              >
                <button
                  type="button"
                  onClick={() => setActiveLook(look)}
                  aria-label={
                    look.video ? "Videoni ko'rish" : "Rasmni kattalashtirish"
                  }
                  className="relative block aspect-[3/4] w-full overflow-hidden text-left"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- owner-only API URL */}
                  <img
                    src={look.image}
                    alt={look.garment?.name ?? "Saqlangan obraz"}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  {look.video && (
                    <>
                      <span className="brand-gradient pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow">
                        <VideoIcon className="size-3" /> Video
                      </span>
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15 transition group-hover:bg-black/30">
                        <span className="brand-gradient flex size-11 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-white/25 transition group-hover:scale-110">
                          <PlayIcon className="ml-0.5 size-5 fill-current" />
                        </span>
                      </span>
                    </>
                  )}
                </button>
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2 pt-6">
                  <span className="truncate text-[11px] font-semibold text-white">
                    {look.garment?.name ?? "—"}
                  </span>
                  <div className="flex items-center gap-1">
                    <a
                      href={aiApi.downloadUrl(look.id)}
                      download={`marosimgo-look-${look.id.slice(0, 8)}.${look.video ? "mp4" : "jpg"}`}
                      aria-label="Yuklab olish"
                      className="rounded-full bg-white/15 p-1.5 text-white transition hover:bg-blue-500/80"
                    >
                      <DownloadIcon className="size-3.5" />
                    </a>
                    <button
                      type="button"
                      aria-label="O'chirish"
                      onClick={() => remove.mutate(look.id)}
                      disabled={remove.isPending}
                      className="rounded-full bg-white/15 p-1.5 text-white transition hover:bg-red-500/80"
                    >
                      {remove.isPending && remove.variables === look.id ? (
                        <Loader2Icon className="size-3.5 animate-spin" />
                      ) : (
                        <Trash2Icon className="size-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* MarosimGo Media / Video Player Modal (portaled to document.body so it always centers in the viewport) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {activeLook && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setActiveLook(null)}
                className="fixed inset-0 z-[100] flex h-dvh w-screen items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-6"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.2 }}
                  onClick={(e) => e.stopPropagation()}
                  className="glass relative flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-neutral-950 shadow-2xl"
                >
                  <button
                    type="button"
                    onClick={() => setActiveLook(null)}
                    aria-label="Yopish"
                    className="absolute top-3 right-3 z-20 flex size-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition hover:bg-black/85"
                  >
                    <XIcon className="size-4" />
                  </button>

                  {activeLook.video ? (
                    <MarosimVideoPlayer
                      src={activeLook.video}
                      poster={activeLook.image}
                      title={activeLook.garment?.name ?? "MarosimGo AI Video"}
                      className="w-full"
                    />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element -- owner-only API URL */
                    <img
                      src={activeLook.image}
                      alt={activeLook.garment?.name ?? "Saqlangan obraz"}
                      className="max-h-[72dvh] w-full bg-black object-contain"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-neutral-950/95 px-4 py-3 text-white">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {activeLook.garment?.name ?? "Saqlangan obraz"}
                      </p>
                      <p className="text-[11px] text-white/60">
                        {activeLook.video
                          ? "AI Video Try-On · MP4"
                          : "AI Foto Try-On"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={aiApi.downloadUrl(activeLook.id)}
                        download={`marosimgo-look-${activeLook.id.slice(0, 8)}.${activeLook.video ? "mp4" : "jpg"}`}
                        className="brand-gradient inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white shadow transition hover:brightness-110"
                      >
                        <DownloadIcon className="size-3.5" />
                        {activeLook.video
                          ? "Videoni yuklab olish"
                          : "Yuklab olish"}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          const id = activeLook.id;
                          setActiveLook(null);
                          remove.mutate(id);
                        }}
                        aria-label="O'chirish"
                        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-white/85 transition hover:bg-red-500/80 hover:text-white"
                      >
                        <Trash2Icon className="size-3.5" /> O&apos;chirish
                      </button>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
