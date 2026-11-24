import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { Writable } from "node:stream";
import { URL } from "node:url";
import { parse } from "parse5";
import { createTextbookMediaCache } from "./textbook-media-cache.mjs";
import { injectNativePhysicsLayout, transientNativePhysics } from "./native-physics-layout.mjs";

const DEFAULT_MAX_BODY_BYTES = 25 * 1024 * 1024;
const MAX_ACTIVITY_STATE_BODY_BYTES = 384 * 1024;
const MAX_RUNTIME_AUDIO_BYTES = 16 * 1024 * 1024;
const STUDENT_ACTIVITY_CONTROLS_V1_TEMPLATES = new Set([
  'sortingDepot', 'bubbleMaze', 'magnetMarbles', 'platformHop',
  'shutterScout', 'listenDelivery', 'fallingTiles', 'compareSnake',
  'slideMerge', 'fireflySwing', 'orchardCatch', 'wordBubbles', 'shapeBridge', 'shadowStage',
]);
const RUNTIME_COOKIE = "mira_openmaic_runtime";
const CLASSROOM_COOKIE_PREFIX = `${RUNTIME_COOKIE}_classroom_`;
const CLASSROOM_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
const SAFE_API_PREFIXES = ["/api/pbl/v2/"];
const SAFE_API_PATHS = new Set([
  "/api/chat",
  "/api/chat/pi",
  "/api/generate/tts",
  "/api/transcription",
  "/api/quiz-grade",
]);
const TEXTBOOK_INTERACTION_PATHS = new Set([
  '/api/chat', '/api/chat/pi', '/api/generate/tts', '/api/transcription',
]);
const PAID_API_PATHS = new Set([
  '/api/chat', '/api/chat/pi', '/api/generate/tts', '/api/transcription', '/api/quiz-grade',
  '/api/pbl/v2/evaluate', '/api/pbl/v2/instructor', '/api/pbl/v2/open-task', '/api/pbl/v2/simulator',
]);
const PUBLIC_ASSET_PREFIXES = [
  "/_next/",
  "/avatars/",
  "/vendor/",
  "/fonts/",
  "/icons/",
  "/logos/",
  "/images/",
];
const FORMAL_TEACHER_ASSET_PATHS = new Set([
  "/teachers/mi-chinese-v1.png",
  "/teachers/ashu-math-v1.png",
  "/teachers/coco-english-v1.png",
  "/teachers/ke-science-v1.png",
]);
const BLOCKED_LEGACY_BRAND_ASSET_PATHS = new Set([
  "/logo-horizontal.png",
  "/openmaic-mark.png",
  "/openmaic-favicon.ico",
  "/openmaic-apple-icon.png",
]);
// The student gateway is a production playback boundary. If its upstream is
// accidentally pointed at `next dev`, fail closed before a refresh client or
// hot-update payload can enter an active classroom.
const NEXT_DEVELOPMENT_ASSET_PATTERN = /(?:hmr|hot-update|react(?:_|-)refresh)/i;
const SECRET_KEYS = new Set([
  "mirateachingcontext",
  "paidbudget",
  "paidbudgets",
  "authorizationid",
  "apikey",
  "api_key",
  "ttsapikey",
  "websearchapikey",
  "imageapikey",
  "videoapikey",
  "asrapikey",
  "baseurl",
  "ttsbaseurl",
]);
// The native quiz and PBL routes resolve their model, provider type, key and
// endpoint from these request headers. A student never selects any of them.
const CLIENT_PROVIDER_HEADERS = new Set([
  "x-model",
  "x-api-key",
  "x-base-url",
  "x-provider-type",
]);

export function createGateway(overrides = {}) {
  const config = gatewayConfig(overrides);
  config.verifiedTextbookMedia = createTextbookMediaCache();
  return http.createServer((request, response) => {
    void handleRequest(request, response, config).catch((error) => {
      if (response.destroyed || response.writableEnded) return;
      if (response.headersSent) {
        response.destroy();
        return;
      }
      const status = Number(error?.statusCode || 502);
      json(response, status, {
        ok: false,
        error:
          error?.payload?.error ||
          (status === 401 ? "openmaic_runtime_session_invalid" : "runtime_gateway_failed"),
        message:
          error?.payload?.message ||
          (status === 401 ? "课堂登录已经失效" : "互动课堂暂时不可用，请稍后重试"),
      });
    });
  });
}

async function handleRequest(request, response, config) {
  const url = new URL(request.url || "/", config.publicOrigin);
  if (url.pathname === "/health") {
    if (request.method !== "GET") return methodNotAllowed(response);
    return json(response, 200, {
      ok: true,
      service: "mira-openmaic-runtime-gateway",
      sourceVersion: config.sourceVersion,
    });
  }
  if (url.pathname === "/mira/launch") {
    if (request.method !== "GET") return methodNotAllowed(response);
    return launch(request, response, url, config);
  }
  if (url.pathname === '/mira/textbook-launch') {
    if (request.method !== 'GET') return methodNotAllowed(response);
    return launchTextbook(request, response, url, config);
  }
  if (url.pathname === "/mira/probe") {
    if (request.method !== "GET") return methodNotAllowed(response);
    return launchConversationProbe(request, response, url, config);
  }

  const selection = selectRuntimeCookie(request, url, config);
  const runtimeToken = selection?.token;
  if (!runtimeToken) return unauthorized(response);
  const runtime = await validateRuntime(runtimeToken, config);
  // The page/referrer only selects a credential; the backend remains the
  // authority for its classroom, student, expiry, and permitted operations.
  if ((selection.classroomId && runtime.classroomId !== selection.classroomId)
      || (selection.entry || (selection.classroomId && runtime.entry)) && selection.entry !== runtime.entry) {
    return unauthorized(response);
  }
  if (runtime.purpose === 'fixed_textbook') {
    return handleTextbookRequest(request, response, url, runtime, runtimeToken, config);
  }
  if (selection.legacy && selection.classroomId && runtime.purpose !== "conversation_probe") {
    // A previously open, matching classroom can migrate on reload without
    // accepting the most recently launched *other* classroom's credential.
    response.setHeader("Set-Cookie", serializeCookie(
      classroomCookieName(selection.classroomId), runtimeToken,
      { maxAge: Math.max(1, Math.floor((Number(runtime.expiresAt) - Date.now()) / 1000)),
        secure: config.secureCookie },
    ));
  }
  if (url.pathname === "/mira/runtime-events") {
    return recordRuntimeEvent(request, response, runtime, config);
  }
  if (url.pathname === "/mira/activity-state") {
    return recordRuntimeActivityState(request, response, runtime, config);
  }
  const decision = authorizeRuntimeRequest(request, url, runtime);
  if (!decision.allowed) {
    return json(response, decision.status || 403, {
      ok: false,
      error: decision.error || "openmaic_route_not_allowed",
      message: "学生课堂不能访问这个功能",
    });
  }
  if (decision.kind === "student-video-export-capability") {
    // The pinned OpenMAIC runtime is also used by trusted content operators,
    // where MP4 rendering may be enabled. Students must never be offered that
    // operator-only control: returning the upstream capability would expose a
    // button whose render job is correctly blocked by this gateway.
    return json(response, 200, { enabled: false });
  }
  if (decision.kind === "runtime-audio") {
    return deliverRuntimeAudio(response, runtime, config, decision.audioId);
  }
  return proxyToUpstream(request, response, url, runtime, config, decision);
}

async function recordRuntimeEvent(request, response, runtime, config) {
  if (runtime.purpose === "conversation_probe") {
    return json(response, 403, {
      ok: false,
      error: "openmaic_probe_runtime_event_blocked",
      message: "验证课堂不能写入学生学习记录",
    });
  }
  const trustedHeaders = {
    "X-Mira-Runtime-Session": String(runtime.runtimeSessionId),
    "X-Mira-Learning-Session": String(runtime.learningSessionId),
    "X-Mira-Runtime-Classroom-Id": String(runtime.classroomId),
  };
  if (request.method === "GET") {
    const result = await backendJson(
      config,
      "/internal/learning/openmaic/runtime/events",
      undefined,
      trustedHeaders,
      "GET",
    );
    const { internal: _internal, ...publicStatus } = result;
    return json(response, 200, publicStatus);
  }
  if (request.method !== "POST") return methodNotAllowed(response);
  if (!isJsonRequest(request)) {
    return json(response, 415, {
      ok: false,
      error: "runtime_event_json_required",
      message: "课堂事件格式无效",
    });
  }
  const raw = await readBody(request, Math.min(config.maxBodyBytes, 8192));
  const event = prepareRuntimeEvent(raw, runtime);
  const result = await backendJson(
    config,
    "/internal/learning/openmaic/runtime/events",
    event,
    trustedHeaders,
  );
  const { internal: _internal, ...publicReceipt } = result;
  return json(response, 200, publicReceipt);
}

async function recordRuntimeActivityState(request, response, runtime, config) {
  if (runtime.purpose === 'conversation_probe') return json(response, 403,
    { ok: false, error: 'openmaic_probe_activity_state_blocked', message: '验证课堂不能保存学生游戏进度' });
  if (!['GET', 'POST'].includes(request.method)) return methodNotAllowed(response);
  let data;
  if (request.method === 'POST') {
    if (!isJsonRequest(request)) return json(response, 415, { ok: false, error: 'activity_state_json_required' });
    try { data = JSON.parse((await readBody(request, MAX_ACTIVITY_STATE_BODY_BYTES)).toString('utf8')); }
    catch (error) { return json(response, error.statusCode === 413 ? 413 : 400,
      { ok: false, error: 'activity_state_json_invalid' }); }
  }
  const result = await backendJson(config, '/internal/learning/openmaic/runtime/activity-state',
    data, trustedRuntimeHeaders(runtime), request.method);
  const { internal: _internal, ...publicState } = result;
  return json(response, 200, publicState);
}

export function prepareRuntimeEvent(raw, runtime) {
  let input;
  try {
    input = JSON.parse(raw.toString("utf8"));
  } catch {
    const error = new Error("invalid runtime event JSON");
    error.statusCode = 400;
    throw error;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return invalidRuntimeEvent();
  }
  const rootKeys = Object.keys(input).sort();
  if (rootKeys.join(",") !== "payload,schemaVersion,sequence,type") {
    return invalidRuntimeEvent();
  }
  if (input.schemaVersion !== "mira.openmaic.student-runtime-event.v1") {
    return invalidRuntimeEvent();
  }
  if (!Number.isInteger(input.sequence) || input.sequence < 1 || input.sequence > 1_000_000) {
    return invalidRuntimeEvent();
  }
  const fieldsByType = {
    scene_entered: ["sceneId", "sceneIndex"],
    action_completed: ["actionId", "sceneId", "sceneIndex"],
    section_speech_completed: ["actionId", "sceneId", "sceneIndex"],
    answer_submitted: ["attemptNumber", "questionId", "response", "sceneId", "sceneIndex"],
    asr_transcribed: ["sceneId", "sceneIndex", "transcript", "turnId"],
    interaction_completed: ["action", "controlSelector", "feedbackText", "objectiveIndex", "sceneId", "sceneIndex", "value"],
    interaction_operation: ["contractSha256", "operation", "operationId", "sceneId", "sceneIndex"],
    classroom_completed: ["sceneId", "sceneIndex"],
  };
  const expectedFields = fieldsByType[input.type];
  if (
    !expectedFields ||
    !input.payload ||
    typeof input.payload !== "object" ||
    Array.isArray(input.payload) ||
    Object.keys(input.payload).sort().join(",") !== expectedFields.join(",")
  ) {
    return invalidRuntimeEvent();
  }
  const payload = { ...input.payload };
  if (input.type === "section_speech_completed" &&
      (runtime.purpose !== "fixed_textbook" || !validTextbookEntry(runtime.entry) ||
       typeof payload.actionId !== "string")) return invalidRuntimeEvent();
  if (
    !Number.isInteger(payload.sceneIndex) ||
    payload.sceneIndex < 0 ||
    payload.sceneIndex >= 100
  ) {
    return invalidRuntimeEvent();
  }
  for (const key of ["sceneId", "actionId", "questionId", "turnId"]) {
    if (key in payload && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(String(payload[key] || ""))) {
      return invalidRuntimeEvent();
    }
  }
  if (input.type === "answer_submitted") {
    if (payload.attemptNumber !== 1) return invalidRuntimeEvent();
    if (
      payload.response == null ||
      (typeof payload.response === "object" && !Array.isArray(payload.response)) ||
      Buffer.byteLength(canonicalJson(payload.response), "utf8") > 4096
    ) {
      return invalidRuntimeEvent();
    }
  }
  if (
    input.type === "asr_transcribed" &&
    (typeof payload.transcript !== "string" ||
      payload.transcript.length === 0 ||
      payload.transcript.trim() !== payload.transcript ||
      Buffer.byteLength(payload.transcript, "utf8") > 4096)
  ) {
    return invalidRuntimeEvent();
  }
  if (input.type === "interaction_completed" && (
    !Number.isInteger(payload.objectiveIndex) || payload.objectiveIndex < 0 || payload.objectiveIndex >= 30 ||
    typeof payload.controlSelector !== "string" || !/^#[A-Za-z][A-Za-z0-9_-]{0,98}$/.test(payload.controlSelector) ||
    !["click", "fill", "range", "select"].includes(payload.action) ||
    typeof payload.value !== "string" || payload.value.length > 500 ||
    (payload.action === "click" && payload.value !== "") ||
    typeof payload.feedbackText !== "string" || !payload.feedbackText.trim() || payload.feedbackText.length > 2000
  )) return invalidRuntimeEvent();
  if (input.type === "interaction_operation" && (
    typeof payload.operationId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(payload.operationId) ||
    typeof payload.contractSha256 !== "string" || !/^[a-f0-9]{64}$/.test(payload.contractSha256) ||
    !payload.operation || typeof payload.operation !== "object" || Array.isArray(payload.operation) ||
    typeof payload.operation.name !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(payload.operation.name) ||
    Buffer.byteLength(canonicalJson(payload.operation), "utf8") > 16384
  )) return invalidRuntimeEvent();
  if (!runtime.runtimeSessionId || !runtime.learningSessionId || !runtime.classroomId) {
    const error = new Error("runtime identity incomplete");
    error.statusCode = 401;
    throw error;
  }
  const material = [
    String(runtime.runtimeSessionId),
    "mira.openmaic.student-runtime-event.v1",
    String(input.sequence),
    String(input.type),
    canonicalJson(payload),
  ].join("\n");
  return {
    schemaVersion: "mira.openmaic.student-runtime-event.v1",
    sequence: input.sequence,
    type: input.type,
    payload,
    idempotencyKey: createHash("sha256").update(material).digest("hex"),
  };
}

function invalidRuntimeEvent() {
  const error = new Error("invalid runtime event");
  error.statusCode = 400;
  throw error;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined || (encoded === "null" && value !== null)) {
    return invalidRuntimeEvent();
  }
  return encoded;
}

async function launch(_request, response, url, config) {
  const ticket = String(url.searchParams.get("ticket") || "");
  if (!/^omt_[A-Za-z0-9_-]{20,100}$/.test(ticket)) {
    return json(response, 400, {
      ok: false,
      error: "invalid_openmaic_launch_ticket",
      message: "课堂登录票据无效",
    });
  }
  const result = await backendJson(config, "/internal/learning/openmaic/runtime/exchange", {
    ticket,
  });
  if (!result.ok || !result.runtimeToken || !CLASSROOM_ID_PATTERN.test(String(result.classroomId || ""))) {
    return unauthorized(response);
  }
  const maxAge = Math.max(1, Math.floor((Number(result.expiresAt) - Date.now()) / 1000));
  response.statusCode = 303;
  response.setHeader(
    "Set-Cookie",
    [RUNTIME_COOKIE, classroomCookieName(result.classroomId)].map(name =>
      serializeCookie(name, result.runtimeToken, { maxAge, secure: config.secureCookie })),
  );
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Location", `/classroom/${encodeURIComponent(result.classroomId)}?mira=1`);
  response.end();
}

async function launchConversationProbe(_request, response, url, config) {
  const ticket = String(url.searchParams.get("ticket") || "");
  if (!/^ompt_[A-Za-z0-9_-]{20,100}$/.test(ticket)) {
    return json(response, 400, {
      ok: false,
      error: "invalid_openmaic_probe_ticket",
      message: "课堂对话验证票据无效",
    });
  }
  const result = await backendJson(config, "/internal/learning/openmaic/runtime/probe/exchange", {
    ticket,
  });
  if (
    !result.ok ||
    result.purpose !== "conversation_probe" ||
    !String(result.runtimeToken || "").startsWith("ompr_") ||
    !result.runtimeSessionId ||
    !result.classroomId ||
    !result.challenge
  ) {
    return unauthorized(response);
  }
  const maxAge = Math.max(1, Math.floor((Number(result.expiresAt) - Date.now()) / 1000));
  response.statusCode = 204;
  response.setHeader(
    "Set-Cookie",
    serializeCookie(RUNTIME_COOKIE, result.runtimeToken, {
      maxAge,
      secure: config.secureCookie,
    }),
  );
  response.setHeader("Cache-Control", "no-store");
  response.end();
}

async function validateRuntime(runtimeToken, config) {
  const isProbe = String(runtimeToken).startsWith("ompr_");
  const isTextbook = String(runtimeToken).startsWith('tbpr_');
  const result = await backendJson(
    config,
    isTextbook ? '/internal/learning/textbooks/runtime/validate' : isProbe
      ? "/internal/learning/openmaic/runtime/probe/validate"
      : "/internal/learning/openmaic/runtime/validate",
    { runtimeToken },
  );
  if (!result.ok || !result.classroomId) {
    const error = new Error("runtime session invalid");
    error.statusCode = 401;
    throw error;
  }
  if (
    isProbe &&
    (result.purpose !== "conversation_probe" || !result.runtimeSessionId || !result.challenge)
  ) {
    const error = new Error("conversation probe session invalid");
    error.statusCode = 401;
    throw error;
  }
  return result;
}

async function launchTextbook(_request, response, url, config) {
  const ticket = url.searchParams.get('ticket') || '';
  if (!ticket.startsWith('tbpt_') || ticket.length > 3000 || url.searchParams.getAll('ticket').length !== 1)
    return unauthorized(response);
  const result = await backendJson(config, '/internal/learning/textbooks/runtime/exchange', { ticket });
  if (!result.ok || !String(result.runtimeToken).startsWith('tbpr_')
      || !/^tbpub_[a-f0-9]{24}$/.test(String(result.classroomId))
      || (result.entry !== undefined && !validTextbookEntry(result.entry))) return unauthorized(response);
  const query = new URLSearchParams({ mira: '1', textbook: '1' });
  if (result.entry) query.set('entry', result.entry);
  const maxAge = Math.max(1, Math.floor((Number(result.expiresAt) - Date.now()) / 1000));
  response.statusCode = 303;
  response.setHeader('Set-Cookie', [RUNTIME_COOKIE, classroomCookieName(result.classroomId, result.entry)].map(name =>
    serializeCookie(name, result.runtimeToken, { maxAge, secure: config.secureCookie })));
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Location', `/classroom/${result.classroomId}?${query}`);
  response.end();
}

export function authorizeTextbookRequest(request, url, runtime) {
  const method = String(request.method || 'GET').toUpperCase();
  if (['/mira/runtime-events', '/mira/textbook-quiz', '/mira/textbook-play', '/mira/activity-state'].includes(url.pathname))
    return { allowed: ['GET', 'POST'].includes(method) && !url.search, kind: 'textbook-record' };
  if (/^\/mira\/textbook-audio\/[a-f0-9]{24}\.wav$/.test(url.pathname))
    return { allowed: method === 'GET' && !url.search, kind: 'textbook-activity-audio' };
  if (TEXTBOOK_INTERACTION_PATHS.has(url.pathname))
    return { allowed: method === 'POST' && !url.search, kind: 'runtime-api', sanitizeJson: true };
  if (method !== 'GET') return method === 'HEAD' && FORMAL_TEACHER_ASSET_PATHS.has(url.pathname)
    ? authorizeRuntimeRequest(request, url, runtime) : { allowed: false };
  if (url.pathname === '/api/server-providers') return { allowed: true, kind: 'json' };
  if (url.pathname === '/api/classroom') {
    const params = url.searchParams;
    const allowed = params.getAll('id').length === 1 && params.get('id') === runtime.classroomId;
    if (params.has('view')) return { allowed: allowed && params.size === 2 && params.get('view') === 'pages',
      kind: 'textbook-classroom', index: true };
    if (params.has('scene')) {
      const sceneId = params.get('scene');
      return { allowed: allowed && params.size === 2 && sceneId.length > 0 && sceneId.length <= 128,
        kind: 'textbook-classroom', sceneId };
    }
    return { allowed, kind: 'textbook-classroom' };
  }
  if (url.pathname.startsWith('/api/classroom-media/')) {
    const media = runtime.media?.find(item => item.path === url.pathname);
    return { allowed: Boolean(media && !url.search), kind: 'textbook-media', media };
  }
  const decision = authorizeRuntimeRequest(request, url, runtime);
  return ['asset', 'document', 'student-video-export-capability'].includes(decision.kind)
    ? decision : { allowed: false };
}

async function handleTextbookRequest(request, response, url, runtime, runtimeToken, config) {
  const decision = authorizeTextbookRequest(request, url, runtime);
  if (!decision.allowed) return json(response, 403, { ok: false, error: 'textbook_route_not_allowed', message: '固定课件不提供这个操作' });
  const trusted = { 'X-Mira-Textbook-Token': runtimeToken };
  if (decision.kind === 'textbook-activity-audio') {
    const upstream = await fetch(new URL(`/internal/learning/textbooks/runtime/play-audio/${url.pathname.split('/').at(-1)}`, `${config.backendUrl}/`), {
      headers: { ...trusted, 'X-Mira-Internal-Token': config.internalToken, 'X-Mira-Internal-Source': 'openmaic-runtime-gateway' },
      redirect: 'error', signal: AbortSignal.timeout(config.backendTimeoutMs),
    });
    if (!upstream.ok) return json(response, upstream.status, { ok: false, message: '声音暂时不可用，请再试一次' });
    if (!/^audio\/wav(?:;|$)/i.test(upstream.headers.get('content-type') || '')) return runtimeAudioDeliveryError();
    const bytes = await readFetchBody(upstream.body, MAX_RUNTIME_AUDIO_BYTES, runtimeAudioBindingError);
    response.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    response.end(bytes);
    return;
  }
  if (decision.kind === 'textbook-classroom') {
    const result = await backendJson(config, '/internal/learning/textbooks/runtime/classroom', undefined, trusted, 'GET');
    const scenes = result.classroom?.scenes || [];
    if (decision.index && result.success) {
      return json(response, 200, { success: true, classroom: {
        stage: result.classroom.stage, scenes: scenes.map(textbookPageSummary), paged: true,
      } });
    }
    const selected = decision.sceneId ? scenes.find(scene => scene.id === decision.sceneId) : undefined;
    if (decision.sceneId && !selected) {
      return json(response, 404, { success: false, error: 'textbook_page_not_found' });
    }
    // The interactive iframe intentionally has an opaque origin. Its media
    // requests cannot carry the classroom's SameSite cookie. Deliver only
    // these exact reviewed bytes inside the authenticated snapshot instead
    // of relaxing iframe isolation or exposing a public media route.
    const verifiedAssets = new Map();
    const publishedScenes = result.success === true && result.classroom?.stage?.id === runtime.classroomId
      ? scenes : [];
    await Promise.all((selected ? [selected] : scenes).map(async scene => {
      // This is delivery metadata, never an authored assertion of ownership.
      delete scene.miraPageNarration;
      bindTextbookStudentActivityControls(scene, runtime, publishedScenes);
      bindTextbookActivityPersistence(scene, runtime);
      if (scene.miraActivity || scene.type !== 'interactive' || typeof scene.content?.html !== 'string') return;
      const embedded = runtime.media.filter(media => scene.content.html.includes(media.path));
      const assets = await Promise.all(embedded.map(async media => {
        if (!verifiedAssets.has(media.path)) {
          verifiedAssets.set(media.path, textbookMediaBytes(media, runtime.releaseSha256, config));
        }
        return { path: media.path, mimeType: media.mimeType,
          base64: (await verifiedAssets.get(media.path)).toString('base64') };
      }));
      // The exact archived bytes above have passed textbookMediaBytes. Resolve
      // ownership while the inert manifests still contain their audited paths;
      // embedding below replaces those paths with data/blob URLs.
      bindTextbookPageNarration(scene, runtime, new Set(assets.map(asset => asset.path)));
      scene.content.html = embedTextbookSceneMedia(scene.content.html, assets);
    }));
    return json(response, 200, selected ? { success: true, scene: selected } : result);
  }
  if (decision.kind === 'textbook-record') {
    let data;
    if (request.method === 'POST') {
      if (!isJsonRequest(request)) return json(response, 415, { ok: false, error: 'textbook_json_required' });
      try {
        const limit = url.pathname === '/mira/activity-state' ? MAX_ACTIVITY_STATE_BODY_BYTES
          : url.pathname === '/mira/runtime-events' ? 24576 : 8192;
        const raw = await readBody(request, limit);
        data = JSON.parse(raw.toString('utf8'));
        // The fixed-course backend uses the authenticated token rather than
        // the generic event's extra idempotency field. Validate the exact
        // envelope here, then forward the unchanged event.
        if (url.pathname === '/mira/runtime-events') prepareRuntimeEvent(raw, runtime);
      }
      catch (error) { return json(response, error.statusCode === 413 &&
        ['/mira/activity-state', '/mira/runtime-events'].includes(url.pathname) ? 413 : 400,
        { ok: false, error: 'textbook_json_invalid' }); }
    }
    const endpoint = url.pathname === '/mira/textbook-quiz' ? 'quiz'
      : url.pathname === '/mira/textbook-play' ? 'play'
      : url.pathname === '/mira/activity-state' ? 'activity-state' : 'events';
    const result = await backendJson(config, `/internal/learning/textbooks/runtime/${endpoint}`, data, trusted, request.method);
    return json(response, 200, result);
  }
  if (decision.kind === 'textbook-media') {
    const media = decision.media;
    const bytes = await textbookMediaBytes(media, runtime.releaseSha256, config);
    response.statusCode = 200;
    response.setHeader('Content-Type', media.mimeType);
    response.setHeader('Content-Length', bytes.length);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.end(bytes);
    return;
  }
  if (decision.kind === 'student-video-export-capability') return json(response, 200, { enabled: false });
  return proxyToUpstream(request, response, url, runtime, config, decision, runtimeToken);
}

function textbookPageSummary(scene) {
  const { id, stageId, order, title, type, outlineId, miraActivity } = scene;
  const content = { type };
  if (type === 'slide') content.canvas = { id, elements: [] };
  if (type === 'quiz') content.questions = [];
  if (type === 'interactive') {
    // Resume and forward navigation use the published participation plan even
    // when the page that carries it has not been opened in this session.
    const scripts = String(scene.content?.html || '').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi);
    content.html = [...scripts].filter(([, attrs]) =>
      /\bid\s*=\s*["']mira-interaction-plan["']/i.test(attrs)
      && /\btype\s*=\s*["']application\/json["']/i.test(attrs)
    ).map(([script]) => script).join('');
  }
  return { id, stageId, order, title, type, outlineId, miraActivity, content, miraPageSummary: true };
}

function bindTextbookStudentActivityControls(scene, runtime, publishedScenes) {
  delete scene.miraStudentActivityControls;
  const contract = runtime.studentActivityControls;
  if (contract?.schemaVersion !== 'mira.textbook.student-activity-controls.v1'
      || runtime.purpose !== 'fixed_textbook' || typeof runtime.classroomId !== 'string'
      || !/^tbpub_[a-f0-9]{24}$/.test(runtime.classroomId) || scene.stageId !== runtime.classroomId
      || typeof runtime.releaseSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(runtime.releaseSha256)
      || typeof scene.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(scene.id)
      || scene.miraPageSummary || scene.miraActivity || scene.type !== 'interactive'
      || scene.content?.type !== 'interactive' || typeof scene.content.html !== 'string' || !scene.content.html.trim()
      || !Array.isArray(contract.scenes)
      || publishedScenes.filter(item => item?.id === scene.id).length !== 1) return;
  const matches = contract.scenes.filter(item => item?.sceneId === scene.id);
  if (matches.length !== 1) return;
  const { template, version, contentSha256 } = matches[0];
  if (!STUDENT_ACTIVITY_CONTROLS_V1_TEMPLATES.has(template) || version !== 1
      || typeof contentSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(contentSha256)
      || createHash('sha256').update(scene.content.html, 'utf8').digest('hex') !== contentSha256) return;
  scene.miraStudentActivityControls = { schemaVersion: contract.schemaVersion,
    releaseSha256: runtime.releaseSha256, contentSha256, template, version };
}

/** Bind only the authenticated release's exact cue/text/media relationship.
 * Called after archived media verification, before sandbox delivery rewriting.
 * Never execute authored JavaScript or recover metadata from an embedding shell.
 */
/** Preserve the backend's hash of immutable source HTML before delivery transforms. */
export function bindTextbookActivityPersistence(scene, runtime) {
  delete scene.miraActivityPersistence;
  delete scene.miraCourseInteraction;
  if (runtime?.purpose !== 'fixed_textbook' || !/^[a-f0-9]{64}$/.test(runtime.releaseSha256 || '')
      || scene.type !== 'interactive' || scene.content?.type !== 'interactive'
      || typeof scene.content.html !== 'string' || !scene.content.html.trim()
      || scene.miraActivity || scene.stageId !== runtime.classroomId
      || !Array.isArray(runtime.activityPersistence)) return;
  const matches = runtime.activityPersistence.filter(item => item?.sceneId === scene.id);
  if (matches.length !== 1 || !/^[a-f0-9]{64}$/.test(matches[0].contentSha256 || '')
      || !Number.isInteger(matches[0].sceneIndex) || matches[0].sceneIndex < 0 || matches[0].sceneIndex >= 60
      || createHash('sha256').update(scene.content.html, 'utf8').digest('hex') !== matches[0].contentSha256) return;
  if (transientNativePhysics(scene.content.html)) return;
  scene.miraActivityPersistence = { schemaVersion: 'mira.textbook.activity-state.v1',
    releaseSha256: runtime.releaseSha256, contentSha256: matches[0].contentSha256 };
  const contract = runtime.courseInteraction;
  if (contract?.schemaVersion !== 'mira.textbook.interaction-operation.v1'
      || !/^[a-f0-9]{64}$/.test(contract.contractSha256 || '') || !Array.isArray(contract.scenes)) return;
  const operations = contract.scenes.filter(item => item?.sceneId === scene.id);
  if (operations.length !== 1 || operations[0].sceneIndex !== matches[0].sceneIndex
      || operations[0].contentSha256 !== matches[0].contentSha256) return;
  scene.miraCourseInteraction = { schemaVersion: contract.schemaVersion,
    contractSha256: contract.contractSha256, contentSha256: operations[0].contentSha256 };
}

export function bindTextbookPageNarration(scene, runtime, verifiedMediaPaths = new Set()) {
  delete scene.miraPageNarration;
  if (runtime?.purpose !== 'fixed_textbook' || !/^tbpub_[a-f0-9]{24}$/.test(runtime.classroomId)
      || scene.stageId !== runtime.classroomId || !/^[\w-]{1,128}$/.test(scene.id)
      || scene.miraActivity || scene.type !== 'interactive' || scene.content?.type !== 'interactive'
      || typeof scene.content.html !== 'string' || !Array.isArray(scene.actions)) return;
  try {
    let duplicateAttribute = false;
    const document = parse(scene.content.html, { scriptingEnabled: true,
      onParseError(error) { if (error.code === 'duplicate-attribute') duplicateAttribute = true; } });
    const scripts = [];
    const visit = node => {
      if (node.tagName === 'script') scripts.push(node);
      // Template contents are inert and are deliberately not traversed.
      for (const child of node.childNodes || []) visit(child);
    };
    visit(document);
    if (duplicateAttribute) return;
    const script = (id, type) => {
      const matches = scripts.filter(node => node.attrs.some(a => a.name === 'id' && a.value === id));
      if (matches.length !== 1 || (type && !matches[0].attrs.some(a => a.name === 'type' && a.value === type))) return null;
      return matches[0].childNodes.map(node => node.value || '').join('');
    };
    const source = script('mira-narration-cues', 'application/json');
    const helper = script('mira-pre-recorded-audio');
    if (!source || !helper) return;
    const payload = JSON.parse(source);
    const matches = [...helper.matchAll(/\bconst clips=(\{[^\n]*?\});let active=null;/g)];
    if (matches.length !== 1 || payload?.schemaVersion !== 'mira.interactive.narration-cues.v1'
        || !Array.isArray(payload.cues) || payload.cues.length < 1 || payload.cues.length > 120) return;
    const clips = JSON.parse(matches[0][1]);
    if (!clips || typeof clips !== 'object' || Array.isArray(clips)
        || Object.keys(clips).length !== payload.cues.length || !Array.isArray(runtime.media)) return;
    const media = new Map(runtime.media.map(item => [item.path, item]));
    if (media.size !== runtime.media.length) return;
    const ids = new Set();
    for (const cue of payload.cues) {
      if (!cue || typeof cue.id !== 'string' || !/^[\w-]{1,128}$/.test(cue.id) || ids.has(cue.id)
          || typeof cue.text !== 'string' || !cue.text.trim() || cue.text.length > 1000
          || !Object.hasOwn(clips, cue.id)) return;
      ids.add(cue.id);
      const audioPath = clips[cue.id];
      const prefix = `/api/classroom-media/${runtime.classroomId}/audio/`;
      if (typeof audioPath !== 'string' || !audioPath.startsWith(prefix)
          || !/^[\w-]+\.(wav|mp3)$/.test(audioPath.slice(prefix.length))) return;
      const asset = media.get(audioPath);
      if (!verifiedMediaPaths.has(audioPath) || !asset || !/^[a-f0-9]{64}$/.test(asset.sha256) || !Number.isInteger(asset.byteSize)
          || asset.byteSize < 1 || asset.byteSize > MAX_RUNTIME_AUDIO_BYTES
          || asset.mimeType !== (audioPath.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav')) return;
    }
    const actionIds = new Set();
    const boundCues = new Set();
    const bindings = [];
    for (const action of scene.actions) {
      if (!action || typeof action.id !== 'string' || !/^[\w-]{1,128}$/.test(action.id) || actionIds.has(action.id)) return;
      actionIds.add(action.id);
      if (action.type !== 'speech') continue;
      // An explicit source-action claim may not contradict that action's text
      // or recording, even when another matching alias would be valid.
      if (payload.cues.some(cue => cue.speechId === action.id
          && (cue.text !== action.text || clips[cue.id] !== action.audioUrl))) return;
      const cues = payload.cues.filter(cue => cue.text === action.text && clips[cue.id] === action.audioUrl);
      // Multiple cue IDs can legitimately reuse one frozen sentence. Require
      // their explicit common speechId; do not guess by text or cue-name role.
      if (cues.some(cue => (cues.length > 1 || Object.hasOwn(cue, 'speechId'))
          && cue.speechId !== action.id)) return;
      for (const cue of cues) {
        if (boundCues.has(cue.id)) return;
        boundCues.add(cue.id);
        bindings.push({ speechId: action.id, cueId: cue.id,
          text: action.text, audioPath: action.audioUrl });
      }
    }
    if (bindings.length) scene.miraPageNarration = {
      schemaVersion: 'mira.textbook.page-narration.v1', classroomId: runtime.classroomId,
      sceneId: scene.id, bindings,
    };
  } catch { /* Malformed legacy manifests keep their original lecture behavior. */ }
}

export function embedTextbookSceneMedia(html, assets) {
  const expandedSize = assets.reduce((size, asset) => size
    + (html.split(asset.path).length - 1) * (asset.base64.length + asset.mimeType.length + 13), html.length);
  if (expandedSize <= 2 * 1024 * 1024) {
    for (const asset of assets) html = html.split(asset.path).join(`data:${asset.mimeType};base64,${asset.base64}`);
    return html;
  }
  // Repeated atlas crops must not duplicate megabytes at every picture URL.
  // Build local object URLs inside the same opaque iframe; no credentials,
  // public media endpoints or additional sandbox permissions are introduced.
  const scriptJson = value => JSON.stringify(value).replace(/</g, '\\u003c');
  // The native host selects its viewport before executing the embedded page.
  // Preserve only an unambiguous head marker; script strings, templates and
  // body markup cannot opt a legacy activity into the responsive profile.
  const document = parse(html, { scriptingEnabled: true });
  const head = document.childNodes.find(node => node.tagName === 'html')?.childNodes
    .find(node => node.tagName === 'head');
  const markers = head?.childNodes.filter(node => node.tagName === 'meta'
    && node.attrs.some(attr => attr.name === 'name' && attr.value.trim().toLowerCase() === 'mira-responsive-activity'));
  const responsive = markers?.length === 1
    && markers[0].attrs.find(attr => attr.name === 'content')?.value.trim() === 'low-reading-v1';
  return '<!doctype html><html><head><meta charset="utf-8">'
    + (responsive ? '<meta name="mira-responsive-activity" content="low-reading-v1">' : '')
    + '</head><body><script>'
    + '(function(){const assets=' + scriptJson(assets) + ';let page=' + scriptJson(html) + ';'
    + 'for(const asset of assets){const binary=atob(asset.base64);const bytes=new Uint8Array(binary.length);'
    + 'for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);'
    + 'const url=URL.createObjectURL(new Blob([bytes],{type:asset.mimeType}));page=page.split(asset.path).join(url);}'
    + 'document.open();document.write(page);document.close();})();</script></body></html>';
}

async function textbookMediaBytes(media, releaseSha256, config) {
  const newFormats = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'model/gltf-binary': '.glb' };
  if (!/^\/api\/classroom-media\/tbpub_[a-f0-9]{24}\/(audio|media)\/[A-Za-z0-9_.-]+$/.test(media.path)
      || !['audio/wav', 'audio/mpeg', 'image/webp', 'image/png', ...Object.keys(newFormats)].includes(media.mimeType)
      || (newFormats[media.mimeType] && !media.path.toLowerCase().endsWith(newFormats[media.mimeType]))
      || !/^[a-f0-9]{64}$/.test(media.sha256) || !Number.isInteger(media.byteSize)
      || media.byteSize <= 0 || media.byteSize > MAX_RUNTIME_AUDIO_BYTES) return runtimeAudioBindingError();
  const key = /^[a-f0-9]{64}$/.test(releaseSha256 || '')
    ? JSON.stringify([releaseSha256, media.path, media.sha256, media.byteSize, media.mimeType])
    : null;
  return config.verifiedTextbookMedia(key, async () => {
    const upstream = await fetch(new URL(media.path, config.upstreamUrl), { redirect: 'error', signal: AbortSignal.timeout(config.upstreamTimeoutMs) });
    if (!upstream.ok) return runtimeAudioDeliveryError();
    const bytes = await readFetchBody(upstream.body, MAX_RUNTIME_AUDIO_BYTES, runtimeAudioBindingError);
    if (bytes.length !== media.byteSize || createHash('sha256').update(bytes).digest('hex') !== media.sha256)
      return runtimeAudioBindingError();
    return bytes;
  });
}

export function authorizeRuntimeRequest(request, url, runtime) {
  const method = String(request.method || "GET").toUpperCase();
  const pathname = url.pathname;
  const classroomId = String(runtime.classroomId || "");

  if (runtime.purpose === "conversation_probe") {
    if (method === "POST" && ["/api/chat", "/api/transcription"].includes(pathname)) {
      return {
        allowed: true,
        kind: "conversation-probe",
        sanitizeJson: pathname === "/api/chat",
      };
    }
    return {
      allowed: false,
      status: 403,
      error: "openmaic_probe_route_not_allowed",
    };
  }

  if (["GET", "HEAD"].includes(method) && FORMAL_TEACHER_ASSET_PATHS.has(pathname)) {
    return { allowed: true, kind: "asset" };
  }

  if (method === "GET" && pathname === `/classroom/${classroomId}`) {
    return { allowed: true, kind: "document" };
  }
  if (method === "GET" && pathname === "/api/classroom") {
    return url.searchParams.get("id") === classroomId
      ? { allowed: true, kind: "json" }
      : { allowed: false, status: 404, error: "classroom_not_found" };
  }
  const runtimeAudioMatch = pathname.match(
    /^\/mira\/runtime-audio\/([A-Za-z0-9][A-Za-z0-9._:-]{0,159})$/,
  );
  if (method === "GET" && runtimeAudioMatch) {
    return {
      allowed: true,
      kind: "runtime-audio",
      audioId: runtimeAudioMatch[1],
    };
  }
  if (method === "GET" && pathname.startsWith(`/api/classroom-media/${classroomId}/`)) {
    return { allowed: true, kind: "media" };
  }
  if (method === "GET" && BLOCKED_LEGACY_BRAND_ASSET_PATHS.has(pathname)) {
    return { allowed: false, status: 404, error: "asset_not_found" };
  }
  if (
    method === "GET" &&
    pathname.startsWith("/_next/") &&
    NEXT_DEVELOPMENT_ASSET_PATTERN.test(pathname)
  ) {
    return { allowed: false, status: 404, error: "asset_not_found" };
  }
  if (
    method === "GET" &&
    (PUBLIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
      /^\/[A-Za-z0-9._-]+\.(?:ico|png|svg|webp|woff2?)$/.test(pathname))
  ) {
    return { allowed: true, kind: "asset" };
  }
  if (method === "GET" && pathname === "/api/export-video/capability") {
    return { allowed: true, kind: "student-video-export-capability" };
  }
  if (method === "GET" && pathname === "/api/server-providers") {
    // OpenMAIC returns provider IDs and reviewed model/voice policy only; its
    // server route never returns credentials or private base URLs. The client
    // needs this metadata to select the same TTS/ASR identity as generation.
    return { allowed: true, kind: "json" };
  }
  if (
    ["GET", "POST", "PUT", "PATCH"].includes(method) &&
    (SAFE_API_PATHS.has(pathname) ||
      SAFE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix)))
  ) {
    return {
      allowed: true,
      kind: "runtime-api",
      sanitizeJson: method !== "GET",
    };
  }

  // Generation, settings, provider configuration, persistence administration,
  // editing, arbitrary media proxying and MP4 render jobs are intentionally not
  // student runtime routes. MP4 export is invoked by Mira's internal content ops.
  return { allowed: false, status: 403, error: "openmaic_route_not_allowed" };
}

async function proxyToUpstream(request, response, url, runtime, config, decision, textbookToken) {
  let upstreamUrl = new URL(url.pathname + url.search, `${config.upstreamUrl}/`);
  let body;
  const method = String(request.method || "GET").toUpperCase();
  if (!["GET", "HEAD"].includes(method)) {
    body = await readBody(request, config.maxBodyBytes);
    // The native routes parse a JSON body whatever content type was declared,
    // so scrub by content as well as by the caller's header.
    if (decision.sanitizeJson && (isJsonRequest(request) || isJsonBody(body))) {
      body = sanitizeRuntimeJson(body, runtime.classroomId, {
        requireRootStageId: decision.kind === "conversation-probe" && url.pathname === "/api/chat",
      });
    }
  }
  const headers = filteredRequestHeaders(request.headers);
  headers.set("x-mira-runtime-session", String(runtime.runtimeSessionId));
  headers.set("x-mira-learning-session", String(runtime.learningSessionId));
  headers.set("x-mira-runtime-classroom-id", String(runtime.classroomId));
  if (runtime.purpose === "conversation_probe") {
    headers.set("x-mira-runtime-purpose", "conversation_probe");
    headers.set("x-mira-verification-challenge", String(runtime.challenge));
  }
  if (method === "POST" && PAID_API_PATHS.has(url.pathname) && runtime.purpose !== "conversation_probe"
      && (runtime.purpose === 'fixed_textbook' || runtime.paidBudgets !== undefined)) {
    let paidRequest;
    if (isJsonRequest(request)) {
      try { paidRequest = JSON.parse(body.toString("utf8")); }
      catch { throw Object.assign(new Error("budget request JSON invalid"), { statusCode: 400 }); }
    } else {
      paidRequest = { audioSha256: createHash("sha256").update(body).digest("hex"), sizeBytes: body.length };
    }
    const fixedTextbook = runtime.purpose === 'fixed_textbook';
    const admitted = await backendJson(config, fixedTextbook
      ? '/internal/learning/textbooks/runtime/paid-call' : "/internal/learning/openmaic/runtime/paid-call", {
      path: url.pathname, request: paidRequest,
    }, fixedTextbook ? { 'X-Mira-Textbook-Token': textbookToken } : trustedRuntimeHeaders(runtime));
    if (admitted.upstreamPath !== undefined) {
      if (!['/api/chat', '/api/chat/pi'].includes(url.pathname)
          || admitted.upstreamPath !== '/api/chat/pi' || admitted.purpose !== 'required_teaching')
        throw Object.assign(new Error('paid request routing invalid'), {statusCode:502});
      upstreamUrl = new URL('/api/chat/pi', `${config.upstreamUrl}/`);
    }
    const binding = admitted.paidBudget;
    if (!admitted.ok || !binding || binding.schemaVersion !== "mira.learning.paid-budget-binding.v1"
        || binding.required !== true || !/^[a-f0-9]{64}$/.test(binding.authorizationId))
      throw Object.assign(new Error("paid interaction unavailable"), { statusCode: 503,
        payload: { error: "learning_budget_unavailable", message: "互动暂时不可用，已经准备好的课程可以继续学习。" } });
    if (admitted.request !== undefined) {
      if (!isJsonRequest(request) || !admitted.request || typeof admitted.request !== "object")
        throw Object.assign(new Error("budget canonical request invalid"), { statusCode: 502 });
      body = Buffer.from(JSON.stringify(admitted.request));
    }
    headers.set("x-mira-paid-budget-required", "1");
    headers.set("x-mira-paid-budget-authorization", binding.authorizationId);
    headers.set("x-mira-internal-token", config.internalToken);
  }
  headers.set("x-forwarded-host", new URL(config.publicOrigin).host);
  headers.set("x-forwarded-proto", new URL(config.publicOrigin).protocol.replace(":", ""));
  const upstream = await fetch(upstreamUrl, {
    method,
    headers,
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(config.upstreamTimeoutMs),
  });

  if (
    decision.kind === "json" &&
    method === "GET" &&
    url.pathname === "/api/classroom" &&
    upstream.ok
  ) {
    const contentType = String(upstream.headers.get("content-type") || "")
      .split(";", 1)[0]
      .trim()
      .toLowerCase();
    if (contentType !== "application/json") {
      return runtimeAudioBindingError();
    }
    const rawClassroom = await readFetchBody(
      upstream.body,
      config.maxBodyBytes,
      runtimeAudioBindingError,
    );
    const manifest = await backendJson(
      config,
      "/internal/learning/openmaic/runtime/audio-manifest",
      undefined,
      trustedRuntimeHeaders(runtime),
      "GET",
    );
    let assembled = injectRuntimeAudioBindings(rawClassroom, runtime, manifest);
    if (runtime.features?.formalEvidence?.runtimeEventAuthority?.schemaVersion
        === 'mira.openmaic.runtime-event-authority.v1') {
      const activityManifest = await backendJson(config,
        '/internal/learning/openmaic/runtime/activity-manifest', undefined,
        trustedRuntimeHeaders(runtime), 'GET');
      assembled = injectRuntimeActivityBindings(assembled, runtime, activityManifest);
    }
    response.statusCode = upstream.status;
    copyResponseHeaders(upstream.headers, response, config, decision, url.pathname);
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Content-Length", String(assembled.length));
    response.end(assembled);
    return;
  }

  response.statusCode = upstream.status;
  copyResponseHeaders(upstream.headers, response, config, decision, url.pathname);
  if (!upstream.body) return response.end();
  if (runtime.purpose === 'fixed_textbook' && decision.kind === 'document' && upstream.ok
      && /^text\/html(?:;|$)/i.test(upstream.headers.get('content-type') || '')) {
    const raw = await readFetchBody(upstream.body, config.maxBodyBytes, runtimeAudioBindingError);
    response.end(injectNativePhysicsLayout(raw.toString('utf8')));
    return;
  }
  // Consume the fetch Web stream directly. Readable.fromWeb adds a second
  // emitter whose late socket-abort error can escape after cancellation.
  // pipeTo owns upstream errors and cancels its reader when the client closes;
  // its rejection stays in this request's async error path.
  await upstream.body.pipeTo(Writable.toWeb(response));
}

export function injectRuntimeActivityBindings(raw, runtime, manifest) {
  let payload;
  try { payload = JSON.parse(raw.toString('utf8')); }
  catch { return runtimeAudioBindingError(); }
  const classroom = payload?.classroom;
  const hash = /^[a-f0-9]{64}$/;
  if (runtime.purpose === 'conversation_probe' || manifest?.ok !== true
      || manifest.schemaVersion !== 'mira.textbook.activity-state.v1'
      || manifest.classroomId !== runtime.classroomId
      || manifest.learningSessionId !== runtime.learningSessionId
      || !hash.test(manifest.releaseSha256 || '')
      || !classroom || classroom.id !== runtime.classroomId
      || classroom.stage?.id !== runtime.classroomId || !Array.isArray(classroom.scenes)
      || classroom.scenes.length < 1 || classroom.scenes.length > 60
      || !Array.isArray(manifest.activities) || manifest.activities.length > 60) return runtimeAudioBindingError();
  const byId = new Map();
  for (const item of manifest.activities) {
    if (!item || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(item.sceneId || '')
        || !Number.isInteger(item.sceneIndex) || item.sceneIndex < 0 || item.sceneIndex >= classroom.scenes.length
        || !hash.test(item.contentSha256 || '') || byId.has(item.sceneId)) return runtimeAudioBindingError();
    byId.set(item.sceneId, item);
  }
  const ordered = [...classroom.scenes].sort((a, b) => a.order - b.order);
  for (const [index, scene] of ordered.entries()) {
    delete scene.miraActivityPersistence;
    const item = byId.get(scene.id);
    const inline = scene.type === 'interactive' && scene.content?.type === 'interactive'
      && typeof scene.content.html === 'string' && scene.content.html.trim();
    if (!inline) {
      if (item) return runtimeAudioBindingError();
      continue;
    }
    if (!item || item.sceneIndex !== index || scene.stageId !== runtime.classroomId
        || createHash('sha256').update(scene.content.html, 'utf8').digest('hex') !== item.contentSha256)
      return runtimeAudioBindingError();
    if (!transientNativePhysics(scene.content.html)) {
      scene.miraActivityPersistence = { schemaVersion: 'mira.textbook.activity-state.v1',
        releaseSha256: manifest.releaseSha256, contentSha256: item.contentSha256 };
    }
    byId.delete(scene.id);
  }
  if (byId.size) return runtimeAudioBindingError();
  return Buffer.from(JSON.stringify(payload));
}

export function injectRuntimeAudioBindings(raw, runtime, manifest) {
  let payload;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return runtimeAudioBindingError();
  }
  const classroomId = String(runtime.classroomId || "");
  const classroom = payload?.classroom;
  const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
  const hashPattern = /^[0-9a-f]{64}$/;
  const expectedClassroomHash = String(manifest?.classroomContentSha256 || "");
  const sceneCount = Array.isArray(classroom?.scenes) ? classroom.scenes.length : 0;
  if (
    payload?.success !== true ||
    !classroom ||
    typeof classroom !== "object" ||
    Array.isArray(classroom) ||
    String(classroom.id || "") !== classroomId ||
    !classroom.stage ||
    typeof classroom.stage !== "object" ||
    Array.isArray(classroom.stage) ||
    !Array.isArray(classroom.scenes) ||
    manifest?.ok !== true ||
    manifest?.schemaVersion !== "mira.openmaic.runtime-audio-manifest.v1" ||
    String(manifest.classroomId || "") !== classroomId ||
    !hashPattern.test(expectedClassroomHash) ||
    sceneCount < 1 ||
    sceneCount > 60 ||
    !Number.isInteger(manifest.speechActionCount) ||
    manifest.speechActionCount < 1 ||
    manifest.speechActionCount > 240 ||
    !Array.isArray(manifest.assets) ||
    manifest.assets.length !== manifest.speechActionCount
  ) {
    return runtimeAudioBindingError();
  }

  // The formal audio sidecar was generated from this exact immutable classroom
  // authority using Python json.dumps(..., sort_keys=True, separators=(",",
  // ":"), ensure_ascii=False). canonicalJson applies the same recursive key
  // ordering and compact UTF-8 representation, so unchanged key insertion
  // order cannot affect the digest.
  const actualClassroomHash = createHash("sha256")
    .update(canonicalJson({ stage: classroom.stage, scenes: classroom.scenes }), "utf8")
    .digest();
  if (!timingSafeEqual(actualClassroomHash, Buffer.from(expectedClassroomHash, "hex"))) {
    return runtimeAudioBindingError();
  }

  const bindings = new Map();
  for (const item of manifest.assets) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return runtimeAudioBindingError();
    }
    const sceneId = String(item.sceneId || "");
    const actionId = String(item.actionId || "");
    const audioId = String(item.audioId || "");
    const deliveryPath = String(item.deliveryPath || "");
    const metadata = item.audioMetadata;
    const key = `${sceneId}\n${actionId}`;
    if (
      !idPattern.test(sceneId) ||
      !idPattern.test(actionId) ||
      !idPattern.test(audioId) ||
      deliveryPath !== `/mira/runtime-audio/${audioId}` ||
      !hashPattern.test(String(item.contentHash || "")) ||
      item.mimeType !== "audio/wav" ||
      !Number.isInteger(item.byteSize) ||
      item.byteSize <= 44 ||
      item.byteSize > MAX_RUNTIME_AUDIO_BYTES ||
      !Number.isInteger(item.durationMs) ||
      item.durationMs < 300 ||
      item.durationMs > 120_000 ||
      !metadata ||
      typeof metadata !== "object" ||
      Array.isArray(metadata) ||
      metadata.schemaVersion !== "mira.openmaic.speech-audio.v1" ||
      metadata.providerId !== "qwen-tts" ||
      metadata.modelId !== "qwen3-tts-flash" ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(String(metadata.voiceId || "")) ||
      metadata.fallbackUsed !== false ||
      bindings.has(key)
    ) {
      return runtimeAudioBindingError();
    }
    bindings.set(key, {
      audioId,
      audioUrl: deliveryPath,
      audioMetadata: {
        schemaVersion: "mira.openmaic.speech-audio.v1",
        providerId: "qwen-tts",
        modelId: "qwen3-tts-flash",
        voiceId: String(metadata.voiceId),
        fallbackUsed: false,
      },
    });
  }

  let speechCount = 0;
  const seenActionIds = new Set();
  for (const scene of classroom.scenes) {
    if (
      !scene ||
      typeof scene !== "object" ||
      Array.isArray(scene) ||
      !idPattern.test(String(scene.id || "")) ||
      !Array.isArray(scene.actions)
    ) {
      return runtimeAudioBindingError();
    }
    delete scene.miraStudentActivityControls;
    let sceneSpeechCount = 0;
    for (const action of scene.actions) {
      if (action?.type !== "speech") continue;
      sceneSpeechCount += 1;
      speechCount += 1;
      if (
        !action ||
        typeof action !== "object" ||
        Array.isArray(action) ||
        !idPattern.test(String(action.id || "")) ||
        seenActionIds.has(String(action.id)) ||
        typeof action.text !== "string" ||
        !action.text.trim()
      ) {
        return runtimeAudioBindingError();
      }
      seenActionIds.add(String(action.id));
      const key = `${scene.id}\n${action.id}`;
      const binding = bindings.get(key);
      if (!binding) return runtimeAudioBindingError();
      if (
        (action.audioId != null && String(action.audioId) !== binding.audioId) ||
        (action.audioUrl != null && String(action.audioUrl) !== binding.audioUrl)
      ) {
        return runtimeAudioBindingError();
      }
      action.audioId = binding.audioId;
      action.audioUrl = binding.audioUrl;
      action.audioMetadata = binding.audioMetadata;
      bindings.delete(key);
    }
    if (sceneSpeechCount < 1 || sceneSpeechCount > 20) {
      return runtimeAudioBindingError();
    }
  }
  if (manifest.speechActionCount !== speechCount || bindings.size !== 0) {
    return runtimeAudioBindingError();
  }
  return Buffer.from(JSON.stringify(payload));
}

async function deliverRuntimeAudio(response, runtime, config, audioId) {
  const upstream = await fetch(
    new URL(
      `/internal/learning/openmaic/runtime/audio/${encodeURIComponent(audioId)}`,
      `${config.backendUrl}/`,
    ),
    {
      method: "GET",
      headers: {
        Accept: "audio/wav",
        ...trustedRuntimeHeaders(runtime),
        "X-Mira-Internal-Token": config.internalToken,
        "X-Mira-Internal-Source": "openmaic-runtime-gateway",
      },
      redirect: "error",
      signal: AbortSignal.timeout(config.backendTimeoutMs),
    },
  );
  if (!upstream.ok) {
    const error = new Error("backend rejected runtime audio");
    error.statusCode = upstream.status === 404 ? 404 : 502;
    error.payload = {
      error:
        upstream.status === 404
          ? "openmaic_runtime_audio_not_found"
          : "openmaic_runtime_audio_unavailable",
      message: upstream.status === 404 ? "课堂音频不存在" : "课堂音频暂时不可用",
    };
    throw error;
  }
  const mimeType = String(upstream.headers.get("content-type") || "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  const expectedHash = String(upstream.headers.get("x-mira-audio-sha256") || "");
  const expectedSize = Number(upstream.headers.get("content-length"));
  if (
    mimeType !== "audio/wav" ||
    !/^[0-9a-f]{64}$/.test(expectedHash) ||
    !Number.isInteger(expectedSize) ||
    expectedSize <= 44 ||
    expectedSize > MAX_RUNTIME_AUDIO_BYTES
  ) {
    return runtimeAudioDeliveryError();
  }
  const bytes = await readFetchBody(upstream.body, MAX_RUNTIME_AUDIO_BYTES);
  if (
    bytes.length !== expectedSize ||
    bytes.subarray(0, 4).toString("ascii") !== "RIFF" ||
    bytes.subarray(8, 12).toString("ascii") !== "WAVE" ||
    createHash("sha256").update(bytes).digest("hex") !== expectedHash
  ) {
    return runtimeAudioDeliveryError();
  }
  response.statusCode = 200;
  response.setHeader("Content-Type", "audio/wav");
  response.setHeader("Content-Length", String(bytes.length));
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'none';");
  response.end(bytes);
}

function trustedRuntimeHeaders(runtime) {
  return {
    "X-Mira-Runtime-Session": String(runtime.runtimeSessionId),
    "X-Mira-Learning-Session": String(runtime.learningSessionId),
    "X-Mira-Runtime-Classroom-Id": String(runtime.classroomId),
  };
}

function runtimeAudioBindingError() {
  const error = new Error("runtime audio binding invalid");
  error.statusCode = 502;
  error.payload = {
    error: "openmaic_runtime_audio_binding_invalid",
    message: "正式课堂音频装配失败",
  };
  throw error;
}

function runtimeAudioDeliveryError() {
  const error = new Error("runtime audio delivery invalid");
  error.statusCode = 502;
  error.payload = {
    error: "openmaic_runtime_audio_integrity_failed",
    message: "课堂音频完整性校验失败",
  };
  throw error;
}

export function sanitizeRuntimeJson(raw, classroomId, { requireRootStageId = false } = {}) {
  if (!raw?.length) return raw;
  let payload;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    const error = new Error("invalid JSON body");
    error.statusCode = 400;
    throw error;
  }
  if (
    requireRootStageId &&
    (!payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      String(payload.stageId || "") !== classroomId)
  ) {
    const error = new Error("conversation probe stageId mismatch");
    error.statusCode = 403;
    throw error;
  }
  const clean = scrub(payload, classroomId, new WeakSet());
  return Buffer.from(JSON.stringify(clean));
}

function scrub(value, classroomId, seen) {
  if (Array.isArray(value)) return value.map((item) => scrub(item, classroomId, seen));
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) throw new Error("cyclic JSON is not allowed");
  seen.add(value);
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    const normalized = key.replace(/[-_]/g, "").toLowerCase();
    if (SECRET_KEYS.has(normalized)) continue;
    if (["classroomid", "stageid"].includes(normalized)) {
      const supplied = String(item || "");
      if (supplied && supplied !== classroomId) {
        const error = new Error("cross-classroom request blocked");
        error.statusCode = 403;
        throw error;
      }
    }
    output[key] = scrub(item, classroomId, seen);
  }
  seen.delete(value);
  return output;
}

async function backendJson(config, path, body, trustedHeaders = {}, method = "POST") {
  const requestOptions = {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...trustedHeaders,
      "X-Mira-Internal-Token": config.internalToken,
      "X-Mira-Internal-Source": "openmaic-runtime-gateway",
    },
    signal: AbortSignal.timeout(config.backendTimeoutMs),
  };
  if (method !== "GET") requestOptions.body = JSON.stringify(body);
  const response = await fetch(new URL(path, `${config.backendUrl}/`), requestOptions);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("backend rejected runtime request");
    error.statusCode = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function filteredRequestHeaders(source) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(source)) {
    const normalized = key.toLowerCase();
    if (
      value == null ||
      normalized.startsWith("x-mira-") ||
      CLIENT_PROVIDER_HEADERS.has(normalized) ||
      ["host", "cookie", "authorization", "content-length", "connection"].includes(normalized)
    )
      continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }
  return headers;
}

function copyResponseHeaders(source, response, config, decision, pathname) {
  const upstreamCsp = source.get("content-security-policy");
  for (const [key, value] of source.entries()) {
    const normalized = key.toLowerCase();
    if (
      [
        "set-cookie",
        "content-security-policy",
        // Node fetch transparently decodes compressed upstream bodies. Do not
        // tell the browser that the already-decoded stream is still encoded.
        "content-encoding",
        "content-length",
        "x-frame-options",
        "connection",
        "transfer-encoding",
      ].includes(normalized)
    )
      continue;
    if (normalized === "location") {
      const rewritten = rewriteLocation(value, config);
      response.setHeader(key, rewritten);
    } else {
      response.setHeader(key, value);
    }
  }
  response.setHeader(
    "Cache-Control",
    decision.kind === "asset" && !pathname.startsWith("/_next/")
      ? "private, max-age=3600"
      : "no-store",
  );
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("X-Content-Type-Options", "nosniff");
  // Same-origin audio/events fetches retain their owning classroom URL when
  // several classrooms are open. Other origins still receive no referrer.
  response.setHeader("Referrer-Policy", decision.kind === "document" ? "same-origin" : "no-referrer");
  response.setHeader(
    "Permissions-Policy",
    "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)",
  );
  response.setHeader(
    "Content-Security-Policy",
    mergeContentSecurityPolicy(upstreamCsp, studentFrameAncestors(config)),
  );
}

function studentFrameAncestors(config) {
  const origins = new Set([config.studentWebOrigin]);
  if (
    config.localLanProductionMode &&
    isPrivateHttpOrigin(config.publicOrigin) &&
    isPrivateHttpOrigin(config.studentWebOrigin)
  ) {
    // A local student tab must embed the gateway on the same host so its Lax
    // session cookie survives iframe navigation. Only these fixed loopback
    // aliases are added; request Host/Origin headers cannot expand this list.
    for (const hostname of ["localhost", "127.0.0.1"]) {
      const origin = new URL(config.studentWebOrigin);
      origin.hostname = hostname;
      origins.add(origin.origin);
    }
  }
  return [...origins].join(" ");
}

function isPrivateHttpOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.username || url.password) return false;
  const hostname = url.hostname.toLowerCase();
  if (hostname === "localhost" || hostname === "[::1]") return true;
  if (hostname.startsWith("[fc") || hostname.startsWith("[fd")) return true;
  const octets = hostname.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)
  ) return false;
  return octets[0] === 10 || octets[0] === 127 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168);
}

export function mergeContentSecurityPolicy(source, studentWebOrigin) {
  const directives = String(source || "")
    .split(";")
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => !value.toLowerCase().startsWith("frame-ancestors "));
  const names = new Set(directives.map((value) => value.split(/\s+/, 1)[0].toLowerCase()));
  directives.push(`frame-ancestors ${studentWebOrigin}`);
  if (!names.has("object-src")) directives.push("object-src 'none'");
  if (!names.has("base-uri")) directives.push("base-uri 'self'");
  return `${directives.join("; ")};`;
}

function rewriteLocation(location, config) {
  try {
    const resolved = new URL(location, `${config.upstreamUrl}/`);
    if (
      resolved.origin === new URL(config.upstreamUrl).origin ||
      resolved.origin === new URL(config.publicOrigin).origin
    ) {
      // Preserve the browser's gateway host (including a local loopback alias).
      // A path beginning with // must not become a protocol-relative redirect.
      const pathname = resolved.pathname.replace(/^\/+/, "/");
      return `${pathname}${resolved.search}${resolved.hash}`;
    }
  } catch {}
  return location;
}

async function readBody(request, maxBytes) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBytes) {
      const error = new Error("request body too large");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readFetchBody(body, maxBytes, fail = runtimeAudioDeliveryError) {
  if (!body) return fail();
  const chunks = [];
  let length = 0;
  // The Web iterator cancels on an early size-limit failure and reports read
  // errors through this promise, without creating an unowned Node Readable.
  for await (const chunk of body) {
    length += chunk.length;
    if (length > maxBytes) return fail();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function isJsonRequest(request) {
  return String(request.headers["content-type"] || "")
    .toLowerCase()
    .includes("application/json");
}

// A body that opens like a JSON document is handled as JSON. Only the
// multipart audio upload legitimately starts with anything else.
function isJsonBody(body) {
  let index = body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf ? 3 : 0;
  while ([0x20, 0x09, 0x0a, 0x0d].includes(body[index])) index += 1;
  return body[index] === 0x7b || body[index] === 0x5b;
}

function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function validTextbookEntry(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(value);
}

function classroomCookieName(classroomId, entry) {
  const identity = entry ? `${classroomId}\n${entry}` : classroomId;
  return CLASSROOM_COOKIE_PREFIX + createHash("sha256").update(identity).digest("hex").slice(0, 32);
}

function documentEntry(url, classroomId) {
  if (!classroomId || url.pathname !== `/classroom/${classroomId}`) return undefined;
  const entries = url.searchParams.getAll('entry');
  if (!entries.length) return undefined;
  return entries.length === 1 && validTextbookEntry(entries[0])
    && /^tbpub_[a-f0-9]{24}$/.test(classroomId) && url.searchParams.get('textbook') === '1' ? entries[0] : null;
}

function classroomInPath(pathname) {
  const match = pathname.match(/^\/classroom\/([^/]+)$/)
    || pathname.match(/^\/api\/classroom-media\/([^/]+)\//);
  if (!match) return "";
  try {
    const id = decodeURIComponent(match[1]);
    return CLASSROOM_ID_PATTERN.test(id) ? id : "";
  } catch { return ""; }
}

function selectRuntimeCookie(request, url, config) {
  let classroomId = classroomInPath(url.pathname);
  const document = classroomId && url.pathname === `/classroom/${classroomId}`;
  let entry = documentEntry(url, classroomId);
  if (entry === null) return null;
  if (url.pathname === "/api/classroom") {
    const ids = url.searchParams.getAll("id");
    if (ids.length !== 1 || !CLASSROOM_ID_PATTERN.test(ids[0])) return null;
    classroomId = ids[0];
  }
  const referer = request.headers.referer;
  if (referer) {
    let source;
    try { source = new URL(referer); } catch { return null; }
    const origins = new Set([new URL(config.publicOrigin).origin]);
    if (config.localLanProductionMode && isPrivateHttpOrigin(config.publicOrigin)) {
      for (const hostname of ["localhost", "127.0.0.1"]) {
        const alias = new URL(config.publicOrigin);
        alias.hostname = hostname;
        origins.add(alias.origin);
      }
    }
    if (source.username || source.password) return null;
    if (origins.has(source.origin)) {
      // The pathname owns the classroom. Only its validated entry selector
      // participates in the credential namespace for same-origin requests.
      const sourceClassroom = classroomInPath(source.pathname);
      if (classroomId && sourceClassroom && classroomId !== sourceClassroom) return null;
      classroomId ||= sourceClassroom;
      if (!document) {
        entry = documentEntry(source, sourceClassroom);
        if (entry === null) return null;
      }
    } else if (!classroomId) {
      // An external page must never select a credential for unscoped APIs.
      return null;
    }
  }
  const cookies = request.headers.cookie;
  const scoped = classroomId && readCookie(cookies, classroomCookieName(classroomId, entry));
  if (scoped) return { token: scoped, classroomId, entry, legacy: false };
  if (entry) return null;
  const legacy = readCookie(cookies, RUNTIME_COOKIE);
  const hasScopedCookies = String(cookies || "").split(";").some(part =>
    part.trim().startsWith(CLASSROOM_COOKIE_PREFIX));
  if (hasScopedCookies) {
    // Static assets have no classroom-specific data and their referrer may
    // be a stylesheet. All new classroom API/audio calls require page scope.
    const asset = authorizeRuntimeRequest(request, url, { classroomId: "" }).kind === "asset";
    if (classroomId || (!asset && !legacy.startsWith("ompr_"))) return null;
  }
  return { token: legacy, classroomId, legacy: true };
}

function serializeCookie(name, value, { maxAge, secure }) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    secure ? "Secure" : "",
    `Max-Age=${maxAge}`,
  ]
    .filter(Boolean)
    .join("; ");
}

function unauthorized(response) {
  return json(response, 401, {
    ok: false,
    error: "openmaic_runtime_session_required",
    message: "请从 Mira 学生学习空间进入课堂",
  });
}

function methodNotAllowed(response) {
  return json(response, 405, {
    ok: false,
    error: "method_not_allowed",
    message: "请求方式不受支持",
  });
}

function json(response, status, payload) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(payload));
}

function gatewayConfig(overrides) {
  const config = {
    port: Number(overrides.port ?? process.env.PORT ?? 3101),
    upstreamUrl: String(
      overrides.upstreamUrl ?? process.env.OPENMAIC_UPSTREAM_URL ?? "http://127.0.0.1:3100",
    ).replace(/\/$/, ""),
    backendUrl: String(
      overrides.backendUrl ?? process.env.MIRA_BACKEND_INTERNAL_URL ?? "http://127.0.0.1:8000",
    ).replace(/\/$/, ""),
    publicOrigin: String(
      overrides.publicOrigin ?? process.env.MIRA_RUNTIME_PUBLIC_ORIGIN ?? "http://127.0.0.1:3101",
    ).replace(/\/$/, ""),
    studentWebOrigin: String(
      overrides.studentWebOrigin ?? process.env.MIRA_STUDENT_WEB_ORIGIN ?? "http://127.0.0.1:3000",
    ).replace(/\/$/, ""),
    internalToken: String(overrides.internalToken ?? process.env.MIRA_INTERNAL_API_TOKEN ?? ""),
    secureCookie: Boolean(overrides.secureCookie ?? process.env.NODE_ENV === "production"),
    localLanProductionMode:
      String(overrides.localLanProductionMode ?? process.env.MIRA_LOCAL_LAN_PRODUCTION_MODE) === "1",
    maxBodyBytes: Number(
      overrides.maxBodyBytes ?? process.env.MIRA_RUNTIME_MAX_BODY_BYTES ?? DEFAULT_MAX_BODY_BYTES,
    ),
    backendTimeoutMs: Number(overrides.backendTimeoutMs ?? 10_000),
    upstreamTimeoutMs: Number(overrides.upstreamTimeoutMs ?? 300_000),
    sourceVersion: "openmaic@1.0.0",
  };
  for (const [label, value] of [
    ["OPENMAIC_UPSTREAM_URL", config.upstreamUrl],
    ["MIRA_BACKEND_INTERNAL_URL", config.backendUrl],
    ["MIRA_RUNTIME_PUBLIC_ORIGIN", config.publicOrigin],
    ["MIRA_STUDENT_WEB_ORIGIN", config.studentWebOrigin],
  ]) {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error(`${label} must be a credential-free HTTP(S) URL`);
    }
  }
  if (config.secureCookie) {
    for (const [label, value] of [
      ["MIRA_RUNTIME_PUBLIC_ORIGIN", config.publicOrigin],
      ["MIRA_STUDENT_WEB_ORIGIN", config.studentWebOrigin],
    ]) {
      if (new URL(value).protocol !== "https:") {
        throw new Error(`${label} must use HTTPS in production`);
      }
    }
  }
  if (!config.internalToken) throw new Error("MIRA_INTERNAL_API_TOKEN is required");
  return config;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createGateway();
  const port = Number(process.env.PORT || 3101);
  server.listen(port, "0.0.0.0", () => {
    process.stdout.write(`Mira OpenMAIC runtime gateway listening on ${port}\n`);
  });
}
