/**
 * Shared contracts between the modules. Plain data only: no DOM logic, no React.
 * Changing this file affects every module.
 */

// ---------- Run context ----------

/** Safari tab and Home Screen app are always reported separately. */
export type DisplayContext = 'safari' | 'standalone'

// ---------- Test results ----------

export type TestStatus = 'pass' | 'fail' | 'unsupported' | 'not-tested'

export type Scalar = string | number | boolean | null
/** One flat row of measured values. Never photos, landmarks or camera IDs. */
export type MeasurementRow = Record<string, Scalar>
export type Measurements = Record<string, Scalar | MeasurementRow[]>

export interface TestRecord {
  status: TestStatus
  measurements: Measurements
  /** Exact error texts, as the browser gave them. */
  errors: string[]
  /** Owner answers: question -> answer. */
  answers: Record<string, string>
  /** ISO time of the last change. */
  updatedAt: string
}

export type TestPatch = Partial<Omit<TestRecord, 'updatedAt'>>

// ---------- Camera ----------

export type CameraFacing = 'front' | 'rear'
export type StreamProfileId = 'standard' | 'high'

export interface StreamProfile {
  id: StreamProfileId
  label: string
  width: number
  height: number
}

export const STREAM_PROFILES: Record<StreamProfileId, StreamProfile> = {
  standard: { id: 'standard', label: 'Standard', width: 1920, height: 1440 },
  high: { id: 'high', label: 'High', width: 4032, height: 3024 },
}

export interface CameraRequest {
  facing: CameraFacing
  profile: StreamProfileId
  /** In memory only. Must never reach the report or storage. */
  deviceId?: string
}

export type CameraStatus =
  | 'idle'
  | 'starting'
  | 'live'
  /** Track muted by the system (call, other app, background). */
  | 'muted'
  /** Track ended without a stop from the app. */
  | 'ended'
  | 'error'

export type CameraErrorKind = 'denied' | 'no-camera' | 'busy' | 'constraints' | 'insecure' | 'unsupported' | 'superseded' | 'unknown'

export interface CameraError {
  kind: CameraErrorKind
  /** Plain advice for the owner. */
  message: string
  /** Exact browser text: "NotAllowedError: ...". */
  exact: string
}

export interface CameraSnapshot {
  status: CameraStatus
  request: CameraRequest | null
  error: CameraError | null
  /** From the getUserMedia call until the first video frame, in ms. */
  startMs: number | null
  /** True after a return from the background when the stream needs a check by the owner. */
  needsRestart: boolean
}

export interface CameraDevice {
  /** In memory only. Must never reach the report or storage. */
  deviceId: string
  label: string
}

/** The only code that calls getUserMedia. */
export interface CameraService {
  getSnapshot(): CameraSnapshot
  subscribe(listener: () => void): () => void
  /** Connects the one preview element. Pass null on unmount. */
  attachVideo(video: HTMLVideoElement | null): void
  getVideo(): HTMLVideoElement | null
  getTrack(): MediaStreamTrack | null
  /** Stops old tracks first. Resolves with the final snapshot; never rejects. */
  start(request: CameraRequest): Promise<CameraSnapshot>
  restart(): Promise<CameraSnapshot>
  stop(): Promise<void>
  listCameras(): Promise<CameraDevice[]>
}

// ---------- Capture ----------

export type CaptureMethod = 'A-takePhoto' | 'B-video-frame' | 'C-native-camera'

export interface CaptureResult {
  id: string
  method: CaptureMethod
  /** Variant of method A: explicit maximum size or no size. */
  variant: 'max-size' | 'no-size' | null
  facing: CameraFacing
  /** Null for the native camera. */
  profile: StreamProfileId | null
  requestedWidth: number | null
  requestedHeight: number | null
  decodedWidth: number | null
  decodedHeight: number | null
  mimeType: string | null
  bytes: number | null
  captureMs: number | null
  /** Null when not applicable (native camera) or not checked. */
  previewAliveAfter: boolean | null
  /** Exact error, or null. */
  error: string | null
  outcome: 'ok' | 'error' | 'unsupported' | 'cancelled'
  /** Original bytes, never changed. In memory only. */
  blob: Blob | null
}

// ---------- Detection: plain typed data, no composition logic ----------

export type DetectionModelId = 'face' | 'pose' | 'object'
export type DetectionDelegate = 'GPU' | 'CPU'
export type DetectionHost = 'worker' | 'main-thread'

/** Normalised 0..1 in the upright, non-mirrored video frame. */
export interface NormalizedPoint {
  x: number
  y: number
  z: number
  /** 0..1 if the model gives it, else null. */
  visibility: number | null
}

/** Normalised 0..1 in the upright, non-mirrored video frame. */
export interface NormalizedBox {
  x: number
  y: number
  width: number
  height: number
}

export interface DetectedObject {
  label: string
  score: number
  box: NormalizedBox
}

interface DetectionBase {
  /** Size of the frame that the model received. */
  frameWidth: number
  frameHeight: number
  /** Time of the frame, from performance.now() on the page. */
  timestampMs: number
  inferenceMs: number
}

export type DetectionFrameResult =
  | (DetectionBase & { model: 'face'; faces: NormalizedPoint[][] })
  | (DetectionBase & { model: 'pose'; poses: NormalizedPoint[][] })
  | (DetectionBase & { model: 'object'; objects: DetectedObject[] })

export type DetectionStatus = 'idle' | 'loading' | 'ready' | 'running' | 'error'

export interface DetectionSnapshot {
  status: DetectionStatus
  model: DetectionModelId | null
  host: DetectionHost | null
  requestedDelegate: DetectionDelegate
  /** What is really active after any fallback. Null before a model loads. */
  activeDelegate: DetectionDelegate | null
  modelLoadMs: number | null
  /** Fallback reasons and errors, exact text. */
  notes: string[]
  error: string | null
  lastResult: DetectionFrameResult | null
}

export interface DetectionService {
  getSnapshot(): DetectionSnapshot
  subscribe(listener: () => void): () => void
  /** Called for each finished inference and for each dropped frame. */
  onSample(listener: (sample: DetectionSample) => void): () => void
  /** Closes the old model first. Resolves with the final snapshot; never rejects. */
  load(model: DetectionModelId, delegate: DetectionDelegate): Promise<DetectionSnapshot>
  /** Starts the frame loop on the given preview element. */
  run(video: HTMLVideoElement): void
  pause(): void
  close(): Promise<void>
}

export type DetectionSample = { kind: 'result'; atMs: number; inferenceMs: number } | { kind: 'dropped'; atMs: number }

// ---------- Blocked connections ----------

export interface BlockedConnections {
  /** CSP violation events seen in the page. */
  pageCspEvents: number
  /** CSP violation events seen in the detection worker. */
  workerCspEvents: number
  /** Calls to another origin that code tried to make, whether or not a CSP event followed. */
  pageExternalAttempts: number
  workerExternalAttempts: number
  /** Hosts only, no paths. */
  hosts: string[]
}

// ---------- Offline ----------

export type OfflineState =
  | { kind: 'unsupported'; reason: string }
  | { kind: 'not-installed' }
  | { kind: 'installing'; doneFiles: number; totalFiles: number; doneBytes: number; totalBytes: number }
  | { kind: 'verifying' }
  | { kind: 'incomplete'; missing: string[] }
  /** Every required file was read back from the cache and its SHA-256 matched. */
  | { kind: 'ready'; version: string; files: number; bytes: number }
  | { kind: 'error'; message: string }

export interface OfflineSnapshot {
  state: OfflineState
  /** True when a new version waits for the owner to press the update button. */
  updateWaiting: boolean
  controlled: boolean
}

export interface OfflineService {
  getSnapshot(): OfflineSnapshot
  subscribe(listener: () => void): () => void
  register(): Promise<void>
  verify(): Promise<void>
  checkForUpdate(): Promise<void>
  /** Activates the waiting version and reloads. Refuses while a test runs. */
  applyUpdate(): Promise<void>
}
