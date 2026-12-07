/**
 * Server-side media and TTS generation for classrooms.
 *
 * Generates image/video files and TTS audio for a classroom,
 * writes them to disk, and returns serving URL mappings.
 */

import { promises as fs } from 'fs';
import path from 'path';
import { createLogger } from '@/lib/logger';
import { CLASSROOMS_DIR } from '@/lib/server/classroom-storage';
import { generateImage } from '@/lib/server/media/image-registry';
import { generateVideo } from '@/lib/server/media/video-registry';
import { normalizeVideoOptions, VIDEO_PROVIDERS } from '@/lib/media/video-providers';
import { generateTTS } from '@/lib/audio/tts-providers';
import { DEFAULT_TTS_VOICES, DEFAULT_TTS_MODELS, TTS_PROVIDERS } from '@/lib/audio/constants';
import { IMAGE_PROVIDERS } from '@/lib/media/image-providers';
import {
  getServerImageProviders,
  getServerVideoProviders,
  getServerTTSProviders,
  resolveImageApiKey,
  resolveImageBaseUrl,
  resolveImageModel,
  resolveVideoApiKey,
  resolveVideoBaseUrl,
  resolveVideoModel,
  resolveTTSApiKey,
  resolveTTSBaseUrl,
} from '@/lib/server/provider-config';
import { resolveMediaSlot, type MediaConnection } from '@/lib/server/model-config/media';
import { SlotDisabledError, SlotUnassignedError } from '@/lib/server/model-config/runtime';
import type { SceneOutline } from '@/lib/types/generation';
import type { Scene } from '@/lib/types/stage';
import type { LegacySpeechAction, SpeechAction } from '@/lib/types/action';
import type { ImageProviderId } from '@/lib/media/types';
import type { VideoProviderId } from '@/lib/media/types';
import type { TTSProviderId } from '@/lib/audio/types';
import { splitLongSpeechActions } from '@/lib/audio/tts-utils';
import { isGeneratedMediaPlaceholder } from '@/lib/media/media-ref';
import { replaceInteractiveMediaPlaceholders } from '@/lib/server/interactive-media-placeholders';
import { VOXCPM_AUTO_VOICE_ID, VOXCPM_TTS_PROVIDER_ID } from '@/lib/audio/voxcpm';
import { assertMiraTtsProviderReady, getMiraTtsPolicy } from '@/lib/server/mira-tts-policy';

interface MiraSpeechAudioMetadata {
  schemaVersion: 'mira.openmaic.speech-audio.v1';
  providerId: string;
  modelId: string;
  voiceId: string;
  fallbackUsed: false;
}

type MiraSpeechAction = LegacySpeechAction & { audioMetadata?: MiraSpeechAudioMetadata };

const log = createLogger('ClassroomMedia');

/**
 * The classroom JSON payload is a pre-conversion transport, not a persisted
 * DSL document. `audioUrl` is gone from the `SpeechAction` contract, but the
 * file-based classroom store has no asset registry to allocate from, so the
 * server still hands the client the serving URL beside the derived `audioId`.
 * The app-side reference converter ingests the URL's bytes and rewrites the
 * pair to one allocated asset id when the classroom is first fetched, before
 * the document is persisted client-side; the URL never enters a stored
 * document.
 */
type ServerTransportSpeechAction = SpeechAction & { audioUrl?: string };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

const DOWNLOAD_TIMEOUT_MS = 120_000; // 2 minutes
const DOWNLOAD_MAX_SIZE = 100 * 1024 * 1024; // 100 MB

async function downloadToBuffer(url: string): Promise<Buffer> {
  const resp = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!resp.ok) throw new Error(`Download failed: ${resp.status} ${resp.statusText}`);
  const contentLength = Number(resp.headers.get('content-length') || 0);
  if (contentLength > DOWNLOAD_MAX_SIZE) {
    throw new Error(`File too large: ${contentLength} bytes (max ${DOWNLOAD_MAX_SIZE})`);
  }
  return Buffer.from(await resp.arrayBuffer());
}

function mediaServingUrl(baseUrl: string, classroomId: string, subPath: string): string {
  return `${baseUrl}/api/classroom-media/${classroomId}/${subPath}`;
}

// ---------------------------------------------------------------------------
// Image / Video generation
// ---------------------------------------------------------------------------

export async function generateMediaForClassroom(
  outlines: SceneOutline[],
  classroomId: string,
  baseUrl: string,
): Promise<Record<string, string>> {
  const mediaDir = path.join(CLASSROOMS_DIR, classroomId, 'media');
  await ensureDir(mediaDir);

  // Collect all media generation requests from outlines
  const requests = outlines.flatMap((o) => o.mediaGenerations ?? []);
  if (requests.length === 0) return {};

  // Resolve providers, excluding operator force-disabled ones (server
  // precedence, #665 — mirror the TTS listing's disabled flag). Fall back to
  // the v1.6.1 deployment capability slot when legacy server-provider entries
  // are empty.
  const imageProviderIds = Object.entries(getServerImageProviders())
    .filter(([, info]) => !info.disabled)
    .map(([id]) => id);
  const videoProviderIds = Object.entries(getServerVideoProviders())
    .filter(([, info]) => !info.disabled)
    .map(([id]) => id);

  const resolveSlot = async (slot: 'image' | 'video'): Promise<MediaConnection | undefined> => {
    try {
      return await resolveMediaSlot(slot, { workspaceId: null });
    } catch (error) {
      if (error instanceof SlotDisabledError || error instanceof SlotUnassignedError) {
        return undefined;
      }
      log.warn(`Failed to resolve ${slot} slot:`, error);
      return undefined;
    }
  };
  const imageSlot = imageProviderIds.length === 0 ? await resolveSlot('image') : undefined;
  const videoSlot = videoProviderIds.length === 0 ? await resolveSlot('video') : undefined;

  const mediaMap: Record<string, string> = {};

  // Separate image and video requests, generate each type sequentially
  // but run the two types in parallel (providers often have limited concurrency).
  const imageRequests = requests.filter(
    (r) => r.type === 'image' && (imageProviderIds.length > 0 || imageSlot !== undefined),
  );
  const videoRequests = requests.filter(
    (r) => r.type === 'video' && (videoProviderIds.length > 0 || videoSlot !== undefined),
  );

  const generateImages = async () => {
    for (const req of imageRequests) {
      try {
        const providerId = (imageProviderIds[0] ?? imageSlot!.providerId) as ImageProviderId;
        const apiKey =
          imageProviderIds.length > 0 ? resolveImageApiKey(providerId) : (imageSlot?.apiKey ?? '');
        const resolvedBaseUrl =
          imageProviderIds.length > 0 ? resolveImageBaseUrl(providerId) : imageSlot?.baseUrl;
        const providerConfig = IMAGE_PROVIDERS[providerId];
        if (providerConfig?.requiresApiKey && !apiKey) {
          log.warn(`No API key for image provider "${providerId}", skipping ${req.elementId}`);
          continue;
        }
        const pinnedModel =
          imageProviderIds.length > 0 ? resolveImageModel(providerId) : imageSlot?.modelId;
        const model = pinnedModel ?? providerConfig?.models?.[0]?.id;

        const result = await generateImage(
          { providerId, apiKey, baseUrl: resolvedBaseUrl, model },
          { prompt: req.prompt, aspectRatio: req.aspectRatio || '16:9' },
        );

        let buf: Buffer;
        let ext: string;
        if (result.base64) {
          buf = Buffer.from(result.base64, 'base64');
          ext = 'png';
        } else if (result.url) {
          buf = await downloadToBuffer(result.url);
          const urlExt = path.extname(new URL(result.url).pathname).replace('.', '');
          ext = ['png', 'jpg', 'jpeg', 'webp'].includes(urlExt) ? urlExt : 'png';
        } else {
          log.warn(`Image generation returned no data for ${req.elementId}`);
          continue;
        }

        const filename = `${req.elementId}.${ext}`;
        await fs.writeFile(path.join(mediaDir, filename), buf);
        mediaMap[req.elementId] = mediaServingUrl(baseUrl, classroomId, `media/${filename}`);
        log.info(`Generated image: ${filename}`);
      } catch (err) {
        log.warn(`Image generation failed for ${req.elementId}:`, err);
      }
    }
  };

  const generateVideos = async () => {
    for (const req of videoRequests) {
      try {
        const providerId = (videoProviderIds[0] ?? videoSlot!.providerId) as VideoProviderId;
        const apiKey =
          videoProviderIds.length > 0 ? resolveVideoApiKey(providerId) : (videoSlot?.apiKey ?? '');
        const resolvedBaseUrl =
          videoProviderIds.length > 0 ? resolveVideoBaseUrl(providerId) : videoSlot?.baseUrl;
        if (!apiKey) {
          log.warn(`No API key for video provider "${providerId}", skipping ${req.elementId}`);
          continue;
        }
        const providerConfig = VIDEO_PROVIDERS[providerId];
        const pinnedModel =
          videoProviderIds.length > 0 ? resolveVideoModel(providerId) : videoSlot?.modelId;
        const model = pinnedModel ?? providerConfig?.models?.[0]?.id;

        const normalized = normalizeVideoOptions(providerId, {
          prompt: req.prompt,
          aspectRatio: (req.aspectRatio as '16:9' | '4:3' | '1:1' | '9:16') || '16:9',
        });

        const result = await generateVideo(
          { providerId, apiKey, baseUrl: resolvedBaseUrl, model },
          normalized,
        );

        const buf = await downloadToBuffer(result.url);
        const filename = `${req.elementId}.mp4`;
        await fs.writeFile(path.join(mediaDir, filename), buf);
        mediaMap[req.elementId] = mediaServingUrl(baseUrl, classroomId, `media/${filename}`);
        log.info(`Generated video: ${filename}`);
      } catch (err) {
        log.warn(`Video generation failed for ${req.elementId}:`, err);
      }
    }
  };

  await Promise.all([generateImages(), generateVideos()]);

  return mediaMap;
}

// ---------------------------------------------------------------------------
// Placeholder replacement in scene content
// ---------------------------------------------------------------------------

export function replaceMediaPlaceholders(scenes: Scene[], mediaMap: Record<string, string>): void {
  if (Object.keys(mediaMap).length === 0) return;

  for (const scene of scenes) {
    if (scene.type === 'interactive') {
      const content = scene.content as { html?: string };
      if (typeof content.html === 'string')
        content.html = replaceInteractiveMediaPlaceholders(content.html, mediaMap);
      continue;
    }
    if (scene.type !== 'slide') continue;
    const canvas = (
      scene.content as {
        canvas?: {
          elements?: Array<{ id: string; src?: string; mediaRef?: string; type?: string }>;
        };
      }
    )?.canvas;
    if (!canvas?.elements) continue;

    for (const el of canvas.elements) {
      if (
        el.type === 'video' &&
        typeof el.mediaRef === 'string' &&
        mediaMap[el.mediaRef] &&
        (!el.src || /^gen_vid_[\w-]+$/i.test(el.src))
      ) {
        el.src = mediaMap[el.mediaRef];
        continue;
      }
      if (
        (el.type === 'image' || el.type === 'video') &&
        typeof el.src === 'string' &&
        isGeneratedMediaPlaceholder(el.src) &&
        mediaMap[el.src]
      ) {
        el.src = mediaMap[el.src];
      }
    }
  }
}

// ---------------------------------------------------------------------------
// TTS generation
// ---------------------------------------------------------------------------

export interface ClassroomTTSGenerationResult {
  providerId: TTSProviderId;
  modelId: string;
  voiceId: string;
  speechCount: number;
}

export function assertClassroomSpeechAudioComplete(scenes: Scene[]): number {
  let speechCount = 0;
  for (const scene of scenes) {
    for (const action of scene.actions || []) {
      if (action.type !== 'speech') continue;
      speechCount += 1;
      const speech = action as MiraSpeechAction;
      if (!speech.text?.trim()) {
        throw new Error(`Speech action ${action.id} has no text`);
      }
      if (!speech.audioId || !speech.audioUrl) {
        throw new Error(`Speech action ${action.id} has no generated audio`);
      }
      if (
        speech.audioMetadata?.schemaVersion !== 'mira.openmaic.speech-audio.v1' ||
        !speech.audioMetadata.providerId ||
        !speech.audioMetadata.modelId ||
        !speech.audioMetadata.voiceId ||
        speech.audioMetadata.fallbackUsed !== false
      ) {
        throw new Error(`Speech action ${action.id} has invalid audio metadata`);
      }
    }
  }
  if (speechCount === 0) {
    throw new Error('TTS was enabled but the classroom contains no speech actions');
  }
  return speechCount;
}

export async function generateTTSForClassroom(
  scenes: Scene[],
  classroomId: string,
  baseUrl: string,
  options: {
    onSpeechAttempted?: (attempted: number) => Promise<void> | void;
    onSpeechGenerated?: (completed: number) => Promise<void> | void;
    storageDirectory?: string;
    expectedSpeechCount?: number;
  } = {},
): Promise<ClassroomTTSGenerationResult> {
  const classroomDirectory = options.storageDirectory || path.join(CLASSROOMS_DIR, classroomId);
  const audioDir = path.join(classroomDirectory, 'audio');
  await ensureDir(audioDir);

  // Resolve TTS provider (exclude browser-native-tts and operator force-disabled
  // providers — server precedence, #665).
  const serverTtsProviders = getServerTTSProviders();
  const policy = getMiraTtsPolicy();
  assertMiraTtsProviderReady(policy, serverTtsProviders);
  const ttsProviderIds = Object.entries(serverTtsProviders)
    .filter(([id, info]) => id !== 'browser-native-tts' && !info.disabled)
    .map(([id]) => id);
  if (ttsProviderIds.length === 0) {
    throw new Error('TTS was enabled but no server TTS provider is configured');
  }

  const providerId = (policy?.providerId || ttsProviderIds[0]) as TTSProviderId;
  const apiKey = resolveTTSApiKey(providerId);
  const ttsProvider = TTS_PROVIDERS[providerId as keyof typeof TTS_PROVIDERS];
  if (ttsProvider?.requiresApiKey && !apiKey) {
    throw new Error(`TTS provider "${providerId}" is configured without its required API key`);
  }
  const ttsBaseUrl = resolveTTSBaseUrl(providerId) || ttsProvider?.defaultBaseUrl;
  const modelId =
    policy?.modelId || DEFAULT_TTS_MODELS[providerId as keyof typeof DEFAULT_TTS_MODELS] || '';
  const voice =
    policy?.voiceId ||
    DEFAULT_TTS_VOICES[providerId as keyof typeof DEFAULT_TTS_VOICES] ||
    'default';
  const format = ttsProvider?.supportedFormats?.[0] || 'mp3';
  const serverVoxCPMVoicePrompt =
    process.env.MIRA_VOXCPM_VOICE_PROMPT?.replace(/[()（）\p{C}]+/gu, ' ').trim() ||
    'warm patient primary school teacher, clear standard pronunciation, medium pace';

  // Freeze the complete provider workload before the first paid request. A
  // split-rule drift must fail with zero attempts, not after spending a prefix
  // of an unexpectedly larger classroom.
  for (const scene of scenes) {
    if (scene.actions) scene.actions = splitLongSpeechActions(scene.actions, providerId);
  }
  const allSpeechActions = scenes.flatMap((scene) =>
    (scene.actions || []).filter((action) => action.type === 'speech'),
  );
  if (
    allSpeechActions.some((action) => !action.text?.trim()) ||
    new Set(allSpeechActions.map((action) => action.id)).size !== allSpeechActions.length
  ) {
    throw new Error('TTS speech workload contains invalid or duplicate actions');
  }
  if (
    options.expectedSpeechCount !== undefined &&
    allSpeechActions.length !== options.expectedSpeechCount
  ) {
    throw new Error(
      `TTS speech workload count ${allSpeechActions.length} does not match expected ${options.expectedSpeechCount}`,
    );
  }

  let attemptedSpeechCount = 0;
  let completedSpeechCount = 0;
  for (const scene of scenes) {
    if (!scene.actions) continue;

    // Use scene order to make audio IDs unique across scenes
    const sceneOrder = scene.order;

    for (const action of scene.actions) {
      if (action.type !== 'speech') continue;
      const speechAction = action as ServerTransportSpeechAction & MiraSpeechAction;
      if (!speechAction.text?.trim()) {
        throw new Error(`Speech action ${action.id} has no text`);
      }
      // Server transport emits the derived id plus the serving URL; the
      // client-side converter collapses the pair into one pool asset on
      // first load. Browser generation allocates pool ids directly.
      const audioId = `tts_s${sceneOrder}_${action.id}`;

      attemptedSpeechCount += 1;
      // Persist the attempt before the provider call. If this callback cannot
      // commit its recovery CAS, fail closed and do not spend the Qwen request.
      await options.onSpeechAttempted?.(attemptedSpeechCount);
      const result = await generateTTS(
        {
          providerId,
          modelId,
          apiKey,
          baseUrl: ttsBaseUrl,
          voice,
          speed: speechAction.speed,
          ...(providerId === VOXCPM_TTS_PROVIDER_ID && voice === VOXCPM_AUTO_VOICE_ID
            ? {
                providerOptions: {
                  backend: 'vllm-omni',
                  voiceMode: 'prompt',
                  voicePrompt: serverVoxCPMVoicePrompt,
                },
              }
            : {}),
        },
        speechAction.text,
      );
      if (!result.audio?.length) {
        throw new Error(`TTS provider returned empty audio for action ${action.id}`);
      }

      const filename = `${audioId}.${result.format || format}`;
      const audioPath = path.join(audioDir, filename);
      await fs.writeFile(audioPath, result.audio);
      const written = await fs.stat(audioPath);
      if (!written.isFile() || written.size === 0) {
        throw new Error(`Generated TTS file is empty for action ${action.id}`);
      }

      speechAction.audioId = audioId;
      speechAction.audioUrl = mediaServingUrl(baseUrl, classroomId, `audio/${filename}`);
      speechAction.audioMetadata = {
        schemaVersion: 'mira.openmaic.speech-audio.v1',
        providerId,
        modelId,
        voiceId: voice,
        fallbackUsed: false,
      };
      completedSpeechCount += 1;
      await options.onSpeechGenerated?.(completedSpeechCount);
      log.info(`Generated TTS: ${filename} (${written.size} bytes)`);
    }
  }

  const speechCount = assertClassroomSpeechAudioComplete(scenes);
  return { providerId, modelId, voiceId: voice, speechCount };
}
