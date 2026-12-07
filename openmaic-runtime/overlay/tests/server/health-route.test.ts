import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { MIRA_MULTISTATE_INTERACTION_POLICY } from '@/lib/server/mira-formal-interaction-design';

const healthRequest = () => new NextRequest('http://runtime.test/api/health');

vi.mock('@/lib/server/provider-config', () => ({
  getParallelSceneConcurrency: () => 0,
  getServerProviders: () =>
    process.env.DEEPSEEK_API_KEY
      ? { deepseek: { models: ['deepseek-v4-pro', 'deepseek-v4-flash'] } }
      : {},
  getServerWebSearchProviders: () => ({}),
  getServerImageProviders: () =>
    process.env.MIRA_TEST_QWEN_IMAGE_KEY ? { 'qwen-image': { models: ['qwen-image-3.0'] } } : {},
  isServerProviderDisabled: () => false,
  resolveImageApiKey: () => process.env.MIRA_TEST_QWEN_IMAGE_KEY || '',
  resolveImageModel: () => 'qwen-image-3.0',
  resolveImageBaseUrl: () => 'https://dashscope.aliyuncs.com',
  getServerVideoProviders: () =>
    process.env.MIRA_TEST_HAPPYHORSE_KEY ? { happyhorse: { models: ['happyhorse-1.0-t2v'] } } : {},
  resolveVideoApiKey: () => process.env.MIRA_TEST_HAPPYHORSE_KEY || '',
  resolveVideoModel: () => 'happyhorse-1.0-t2v',
  resolveVideoBaseUrl: () => 'https://dashscope.aliyuncs.com',
  getServerTTSProviders: () => ({ 'qwen-tts': { disabled: false } }),
  getServerASRProviders: () => ({ 'qwen-asr': {} }),
  resolveTTSApiKey: () => process.env.MIRA_TEST_QWEN_API_KEY || '',
  resolveASRApiKey: () => process.env.MIRA_TEST_QWEN_API_KEY || '',
  resolveTTSBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
  resolveASRBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
  resolveApiKey: () => process.env.DEEPSEEK_API_KEY || '',
  resolveBaseUrl: () => process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  resolveWebSearchApiKey: (provider: string, clientKey?: string) =>
    provider === 'brave' && clientKey === undefined ? process.env.MIRA_TEST_BRAVE_KEY || '' : '',
}));

vi.mock('@/lib/config/feature-flags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/config/feature-flags')>()),
  isAgentRuntimeConfigured: () => true,
}));

vi.mock('@/lib/server/agent-runtime/web-search', () => ({
  resolveWebSearchCapability: () => ({ providerId: 'brave', apiKey: '' }),
}));

vi.mock('@/lib/server/agent-runtime/agent-driver-model', () => ({
  resolveAgentDriverModel: async () => ({ model: { id: 'test-agent-model' } }),
}));

vi.mock('@/lib/server/agent-runtime/store', () => ({
  getAgentSessionStore: async () => ({ getSession: async () => null }),
}));

describe('GET /api/health structured scene runtime policy', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS = '1';
    process.env.MIRA_OPENMAIC_QWEN_TTS_MODEL = 'qwen3-tts-flash';
    process.env.MIRA_OPENMAIC_QWEN_TTS_VOICE = 'Serena';
    process.env.MIRA_OPENMAIC_REQUIRE_QWEN_ASR = '1';
    process.env.MIRA_OPENMAIC_QWEN_ASR_MODEL = 'qwen3-asr-flash';
    process.env.MIRA_TEST_QWEN_API_KEY = 'test-qwen-key';
    process.env.MIRA_TEST_QWEN_IMAGE_KEY = 'test-qwen-image-key';
    process.env.DEFAULT_IMAGE_PROVIDER = 'qwen-image';
    process.env.MIRA_TEST_HAPPYHORSE_KEY = 'test-happyhorse-key';
    process.env.DEFAULT_VIDEO_PROVIDER = 'happyhorse';
    process.env.MODEL_ROUTES = JSON.stringify({
      'maic-agent-driver': {
        model: 'deepseek:deepseek-v4-pro',
        api: 'openai-completions',
        thinking: { mode: 'enabled', enabled: true },
      },
      'mira-courseware-creator': {
        model: 'deepseek:deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
      'mira-courseware-verifier': {
        model: 'deepseek:deepseek-v4-flash',
        thinking: { mode: 'disabled', enabled: false },
      },
      'generate-classroom': {
        model: 'deepseek:deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
      'web-search-query-rewrite': {
        model: 'deepseek:deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
    });
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.DEEPSEEK_BASE_URL;
    delete process.env.MIRA_TEST_BRAVE_KEY;
    process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_ENABLED = '1';
    process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_SOURCE_JOB_ID = 'uKQl3vMr4d';
    process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_PATCH_SHA256 = 'c'.repeat(64);
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_ENABLED = '1';
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_SOURCE_JOB_ID = 'uKQl3vMr4d';
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PARENT_RECOVERY_ID =
      'omrec_383729f8f7f637dc1cdc65d4';
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PATCH_SHA256 = 'd'.repeat(64);
  });

  afterEach(() => {
    delete process.env.MIRA_TEST_BRAVE_KEY;
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    delete process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS;
    delete process.env.MIRA_OPENMAIC_QWEN_TTS_MODEL;
    delete process.env.MIRA_OPENMAIC_QWEN_TTS_VOICE;
    delete process.env.MIRA_OPENMAIC_REQUIRE_QWEN_ASR;
    delete process.env.MIRA_OPENMAIC_QWEN_ASR_MODEL;
    delete process.env.MIRA_TEST_QWEN_API_KEY;
    delete process.env.MIRA_TEST_QWEN_IMAGE_KEY;
    delete process.env.DEFAULT_IMAGE_PROVIDER;
    delete process.env.MIRA_TEST_HAPPYHORSE_KEY;
    delete process.env.DEFAULT_VIDEO_PROVIDER;
    delete process.env.MODEL_ROUTES;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.DEEPSEEK_BASE_URL;
    delete process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_ENABLED;
    delete process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_SOURCE_JOB_ID;
    delete process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_PATCH_SHA256;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_ENABLED;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_SOURCE_JOB_ID;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PARENT_RECOVERY_ID;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PATCH_SHA256;
  });

  it('reports authoring supply separately from unchanged student supply without credentials', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-current-flash-v1';
    process.env.DEEPSEEK_API_KEY = 'original-test-only';
    process.env.DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';
    vi.stubEnv('MIRA_OPENMAIC_AUTHORING_DEEPSEEK_SERVICE', 'autorouter');
    vi.stubEnv('AUTOROUTER_DEEPSEEK_API_KEY', 'author-test-secret-must-not-leak');
    vi.stubEnv('AUTOROUTER_DEEPSEEK_BASE_URL', 'https://api.autorouter.top/v1');
    try {
      const { GET } = await import('@/app/api/health/route');
      const response = await GET(healthRequest()); const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.runtimePolicy.authoringModelService).toEqual({ scope: 'courseware-authoring', service: 'autorouter',
        host: 'api.autorouter.top', wireModels: { 'deepseek-v4-pro': 'deepseek-v4-pro', 'deepseek-flash': 'deepseek-v4.1-flash' }, automaticFallback: false });
      expect(body.runtimePolicy.modelService).toMatchObject({ service: 'official-or-custom', wireModels: { 'deepseek-flash': 'deepseek-flash' } });
      expect(body.runtimePolicy.tts).toMatchObject({ providerId: 'qwen-tts', voiceId: 'Serena' });
      expect(body.runtimePolicy.asr).toMatchObject({ providerId: 'qwen-asr' });
      expect(JSON.stringify(body)).not.toContain('author-test-secret');
      expect(JSON.stringify(body)).not.toContain('original-test-only');
    } finally { vi.unstubAllEnvs(); }
  });

  it('returns the exact policy resolved from the effective server-owned routes', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    process.env.MODEL_ROUTES = JSON.stringify({
      ...JSON.parse(process.env.MODEL_ROUTES || '{}'),
      'scene-content': 'attacker:model',
    });
    process.env.DEEPSEEK_API_KEY = 'fake-secret-must-not-leak';
    process.env.DEEPSEEK_BASE_URL = 'https://fake-base-url-must-not-leak.invalid/v1';

    const { GET } = await import('@/app/api/health/route');
    const response = await GET(healthRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.capabilities.tts).toBe(true);
    expect(body.capabilities.asr).toBe(true);
    expect(body.runtimePolicy.tts).toEqual({
      enforced: true,
      providerId: 'qwen-tts',
      modelId: 'qwen3-tts-flash',
      voiceId: 'Serena',
    });
    expect(body.runtimePolicy.asr).toEqual({
      enforced: true,
      providerId: 'qwen-asr',
      modelId: 'qwen3-asr-flash',
      fallbackAllowed: false,
    });
    expect(body.runtimePolicy.structuredScene).toEqual({
      enforced: true,
      policyId: 'deepseek-v4-pro-flash-v1',
      providerId: 'deepseek',
      modelId: 'deepseek-v4-pro',
      stages: [
        'scene-content',
        'scene-content:slide',
        'scene-content:quiz',
        'scene-content:interactive',
        'scene-content:pbl',
        'scene-actions',
      ],
      thinking: { mode: 'disabled', enabled: false },
    });
    expect(body.runtimePolicy.modelPolicy).toEqual({
      schemaVersion: 'mira.openmaic.professional-model-policy.v1',
      policyId: 'deepseek-v4-pro-flash-v1',
      agentDriver: {
        providerId: 'deepseek',
        modelId: 'deepseek-v4-pro',
        thinking: { mode: 'enabled', enabled: true, effort: 'high' },
      },
      coursewareCreator: {
        providerId: 'deepseek',
        modelId: 'deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
      coursewareVerifier: {
        providerId: 'deepseek',
        modelId: 'deepseek-v4-flash',
        thinking: { mode: 'disabled', enabled: false },
      },
      structuredScene: {
        policyId: 'deepseek-v4-pro-flash-v1',
        providerId: 'deepseek',
        modelId: 'deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
      fallbackAllowed: false,
    });
    expect(body.runtimePolicy.deterministicRecovery).toEqual({
      enabled: true,
      sourceJobId: 'uKQl3vMr4d',
      policyVersion: 'mira-sample-deterministic-classroom.v1',
      canonicalSpecSha256: '879040700d374f045058b09cbf6ed6e956ebf97d8c8d9008477063458c5ef7b6',
      patchSha256: 'c'.repeat(64),
    });
    expect(body.runtimePolicy.ttsCredentialRecovery).toEqual({
      enabled: true,
      sourceJobId: 'uKQl3vMr4d',
      parentRecoveryId: 'omrec_383729f8f7f637dc1cdc65d4',
      policyVersion: 'mira-sample-tts-credential-recovery.v1',
      canonicalSpecSha256: '879040700d374f045058b09cbf6ed6e956ebf97d8c8d9008477063458c5ef7b6',
      patchSha256: 'd'.repeat(64),
    });
    expect(body.runtimePolicy.studentChrome).toEqual({
      enforced: true,
      policyVersion: 'mira-student-chrome.v6',
      marker: 'mira=1',
      locale: 'zh-CN',
      theme: 'light',
      autoPlayDefault: true,
      autoPlayPersistence: 'student-session',
      audioStartPersistence: 'classroom-tab-session',
      manualAutoPlayToggleEnabled: true,
      asrEnabled: true,
      asrPersistence: 'student-session',
      manualAsrToggleEnabled: false,
      operatorAsrPreferencePreserved: true,
      operatorChromePreserved: true,
      headerControlsHidden: true,
      exportsHidden: true,
      teacherIdentity: {
        agentId: 'mira-sample-teacher',
        avatar: '/avatars/teacher-2.png',
      },
    });
    expect(body.runtimePolicy.formalGeneration).toEqual({
      enforced: true,
      policyId: 'mira.openmaic.formal-runtime.v4-deepseek-professional',
      idempotencyKey: 'runtimeRequestId',
      queryByRuntimeRequestId: true,
      speechAudioGenerated: true,
      coursewareAuthority: {
        schemaVersion: 'mira.openmaic.courseware-authority.v2-professional',
        generationOwner: 'openmaic',
        providerInvocation: 'professional_agent',
        classroomCompilation: 'professional_skill_workflow',
        backendProviderCredentialsAccepted: false,
      },
      professionalCreation: {
        interactionDesignPolicy: MIRA_MULTISTATE_INTERACTION_POLICY,
        playfulLearningPolicy: {
          schemaVersion: 'mira.openmaic.playful-learning.v1',
          policyId: 'mira-primary-playful-exploration.v1',
          aiDesigned: true, lockedAssessmentPreserved: true, maxQuizScenes: 2,
          minimumReplayableGames: 1, threeDUsage: 'teaching_need',
        },
        schemaVersion: 'mira.openmaic.professional-creation.v1',
        mode: 'professional_skill',
        workflowVersion: 'openmaic-pro-agent.v1',
        skillId: 'mira-primary-courseware',
        supportingSkillIds: ['k12-core-literacy-planning', 'deep-interactive'],
        userPromptRequired: false,
        webSearch: {
          enabled: true,
          providerManaged: true,
          maxCalls: 4,
          citationsRequired: true,
          primarySourcesPreferred: true,
          minimumFetchedSources: 1,
        },
        studentToolsEnabled: false,
        image: {
          schemaVersion: 'mira.openmaic.formal-image-policy.v2',
          policyId: 'mira-formal-qwen-image.v2',
          enabled: true,
          providerManaged: true,
          providerId: 'qwen-image',
          modelId: 'qwen-image-3.0',
          usage: 'teaching_need',
          assetValidationRequired: true,
        },
        skillOrchestration: {
          schemaVersion: 'mira.openmaic.skill-orchestration.v2',
          profileId: 'mira-primary-adaptive.v2',
          registryId: 'openmaic-builtin-skills.v1-23',
          baseSkillIds: [
            'mira-primary-courseware',
            'stage-design',
            'k12-core-literacy-planning',
            'deep-interactive',
            'slide-craft',
            'learning-to-learn',
          ],
          selectionMode: 'server_rules',
          mainMethodMax: 1,
          decisionCoverageRequired: true,
          sceneContextRequired: true,
          gradeBoundaryRequired: true,
        },
        video: {
          schemaVersion: 'mira.openmaic.formal-video-policy.v1',
          policyId: 'mira-formal-happyhorse-video.v1',
          enabled: true,
          providerManaged: true,
          providerId: 'happyhorse',
          modelId: 'happyhorse-1.0-t2v',
          usage: 'teaching_need',
          maxCalls: 1,
          maxVideos: 1,
          durationSec: 5,
          resolution: '720p',
          aspectRatio: '16:9',
          assetValidationRequired: true,
        },
        teachingQuality: {
          schemaVersion: 'mira.openmaic.teaching-quality-policy.v1',
          policyId: 'mira-primary-quality.v1',
          gradeBoundaryRequired: true,
          finalSnapshotRequired: true,
          independentReviewRequired: true,
          renderedScenesRequired: true,
          maxReviewAttempts: 3,
        },
      },
      studentRuntimeEvents: {
        enforced: true,
        schemaVersion: 'mira.openmaic.student-runtime-events.v1',
        classroomAuthoritySchema: 'mira.openmaic.runtime-event-authority.v1',
        endpoint: '/mira/runtime-events',
        authority: 'mira-backend',
        clientIdentityAccepted: false,
        clientScoreAccepted: false,
      },
      contract: {
        schemaVersion: 'mira.openmaic.formal-runtime.v4-deepseek-professional',
        scenePlanning: {
          mode: 'adaptive',
          authority: 'openmaic_professional_agent',
          exactCountRequired: false,
          allowedSceneTypes: ['slide', 'quiz', 'interactive', 'pbl'],
          requiredSceneTypes: ['slide', 'quiz', 'interactive'],
          defaultDurationMinutes: { min: 15, max: 30 },
          scenesPerMinute: { min: 1, max: 2 },
          maxSceneCount: 60,
        },
        roster: { teacherCount: 1, peerCount: 4 },
        speechRequiredForEveryScene: true,
        speechActions: {
          perScene: { min: 1, max: 20 },
          total: { min: 1, max: 240 },
          interactiveSpotlightRequired: false,
        },
        distinctPeerDiscussions: 2,
        teacherEvidence: ['spotlight', 'widget_highlight'],
        slideSpotlight: {
          minimumPerSlide: 1,
          targetMustBeRenderable: true,
          focusExplanationSequenceRequired: true,
          consecutiveSpotlightsAllowed: true,
        },
        interactive: {
          allowedWidgetTypes: ['simulation', 'diagram', 'code', 'game', 'visualization3d'],
          widgetConfigRequired: true,
          productiveScriptRequired: true,
          noopRejected: true,
          fake3dRejected: true,
        },
        whiteboardRequired: false,
      },
    });
    expect(body.runtimePolicy.instrumentationBoundary).toEqual({
      nodeRuntimeOnly: true,
      edgeBundle: 'excluded',
      collector: 'asset-collector-schedule',
      serverExternalPackages: ['@openmaic/storage', 'pg'],
    });
    expect(body.runtimePolicy.professionalResearch).toEqual({
      schemaVersion: 'mira.openmaic.professional-research.v1',
      professionalWorkbench: {
        upstreamVersion: '1.0.0',
        primarySkillId: 'mira-primary-courseware',
        proModeAvailableToOperators: true,
        availableToStudentRuntime: false,
      },
      webSearch: {
        defaultEnabled: true,
        operatorOnly: false,
        formalGenerationEnabled: true,
        studentRuntimeEnabled: false,
        maxCallsPerCourse: 4,
        citationsRequired: true,
        primarySourcesPreferred: true,
      },
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('fake-secret-must-not-leak');
    expect(serialized).not.toContain('fake-base-url-must-not-leak');
    expect(serialized).not.toContain('apiKey');
    expect(serialized).not.toContain('baseUrl');
  });

  it('reports formal generation readiness without sample TTS or ASR readiness', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    delete process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS;
    delete process.env.MIRA_OPENMAIC_QWEN_TTS_MODEL;
    delete process.env.MIRA_OPENMAIC_QWEN_TTS_VOICE;
    delete process.env.MIRA_OPENMAIC_REQUIRE_QWEN_ASR;
    delete process.env.MIRA_OPENMAIC_QWEN_ASR_MODEL;
    process.env.DEEPSEEK_API_KEY = 'formal-generation-test-key';
    const { NextRequest } = await import('next/server');
    const { GET } = await import('@/app/api/health/route');
    const response = await GET(
      new NextRequest('http://runtime.test/api/health?scope=formal-generation'),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.version).toBe('1.0.0');
    expect(body.runtimePolicy.webSearch).toEqual({
      schemaVersion: 'mira.openmaic.web-search-production-config.v1',
      providerId: 'brave',
      productionMode: 'public_html',
      formalProductionConfigured: false,
      verification: 'configuration_only',
    });
    expect(body.capabilities).toEqual({
      formalGeneration: true,
      professionalAgent: true,
      webSearch: true,
      speechAudioGeneration: true,
      imageGeneration: true,
      videoGeneration: true,
    });
    expect(body.runtimePolicy.formalGeneration).toMatchObject({
      policyId: 'mira.openmaic.formal-runtime.v4-deepseek-professional',
      speechAudioGenerated: true,
      studentRuntimeEvents: {
        enforced: true,
        schemaVersion: 'mira.openmaic.student-runtime-events.v1',
        classroomAuthoritySchema: 'mira.openmaic.runtime-event-authority.v1',
        endpoint: '/mira/runtime-events',
        authority: 'mira-backend',
        clientIdentityAccepted: false,
        clientScoreAccepted: false,
      },
    });
    expect(body.runtimePolicy.tts).toBeUndefined();
    expect(body.runtimePolicy.asr).toBeUndefined();
    expect(body.runtimePolicy.formalAudio).toMatchObject({
      schemaVersion: 'mira.openmaic.formal-audio.v1',
      segmentCount: { mode: 'per_speech_action', min: 1, max: 240 },
      tts: { providerId: 'qwen-tts', modelId: 'qwen3-tts-flash' },
      asr: { providerId: 'qwen-asr', modelId: 'qwen3-asr-flash' },
    });
    expect(body.runtimePolicy.modelPolicy).toMatchObject({
      policyId: 'deepseek-v4-pro-flash-v1',
      coursewareCreator: { modelId: 'deepseek-v4-pro' },
      coursewareVerifier: { modelId: 'deepseek-v4-flash' },
      fallbackAllowed: false,
    });
  });

  it('fails formal generation readiness when the OpenMAIC Qwen credential is absent', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    delete process.env.MIRA_TEST_QWEN_API_KEY;
    const { NextRequest } = await import('next/server');
    const { GET } = await import('@/app/api/health/route');
    const response = await GET(
      new NextRequest('http://runtime.test/api/health?scope=formal-generation'),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      success: false,
      errorCode: 'PROVIDER_DISABLED',
      error: 'Formal readiness providers are unavailable',
    });
    expect(JSON.stringify(body)).not.toContain('apiKey');
  });

  it('returns 503 when the fixed policy env is missing', async () => {
    const { GET } = await import('@/app/api/health/route');
    const response = await GET(healthRequest());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      success: false,
      errorCode: 'PROVIDER_DISABLED',
      error: 'MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY is required.',
    });
    expect(body.runtimePolicy).toBeUndefined();
  });

  it('returns 503 without echoing a caller-controlled policy id', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'hostile-policy-secret';

    const { GET } = await import('@/app/api/health/route');
    const response = await GET(healthRequest());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toBe('Unsupported MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY; expected a supported frozen policy.');
    expect(JSON.stringify(body)).not.toContain('hostile-policy-secret');
  });

  it('returns 503 when effective route validation reports a mismatch', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    vi.doMock('@/lib/server/model-routes', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@/lib/server/model-routes')>()),
      getMiraStructuredSceneRuntimePolicy: () => {
        throw new Error('Structured scene route mismatch for scene-content:quiz.');
      },
      getMiraProfessionalModelRuntimePolicy: () => {
        throw new Error('Structured scene route mismatch for scene-content:quiz.');
      },
    }));

    const { GET } = await import('@/app/api/health/route');
    vi.doUnmock('@/lib/server/model-routes');
    const response = await GET(healthRequest());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      success: false,
      errorCode: 'PROVIDER_DISABLED',
      error: 'Structured scene route mismatch for scene-content:quiz.',
    });
    expect(body.runtimePolicy).toBeUndefined();
  });

  it.each(['missing-key', 'wrong-default', 'missing-default'])(
    'does not claim new formal video readiness with %s',
    async (mode) => {
      process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
      process.env.DEEPSEEK_API_KEY = 'formal-generation-test-key';
      if (mode === 'missing-key') delete process.env.MIRA_TEST_HAPPYHORSE_KEY;
      if (mode === 'wrong-default') process.env.DEFAULT_VIDEO_PROVIDER = 'other';
      if (mode === 'missing-default') delete process.env.DEFAULT_VIDEO_PROVIDER;
      const { GET } = await import('@/app/api/health/route');
      const response = await GET(
        new NextRequest('http://runtime.test/api/health?scope=formal-generation'),
      );
      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body).toMatchObject({
        success: false,
        errorCode: 'PROVIDER_DISABLED',
        error: 'FORMAL_VIDEO_PROVIDER_NOT_READY',
      });
      expect(JSON.stringify(body)).not.toContain('test-happyhorse-key');
      // Ordinary runtime health remains available for existing classroom playback.
      expect((await GET(healthRequest())).status).toBe(200);
    },
  );

  it('does not claim new formal image readiness without a configured image provider', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    process.env.DEEPSEEK_API_KEY = 'formal-generation-test-key';
    delete process.env.MIRA_TEST_QWEN_IMAGE_KEY;
    const { GET } = await import('@/app/api/health/route');
    const response = await GET(
      new NextRequest('http://runtime.test/api/health?scope=formal-generation'),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ success: false, errorCode: 'PROVIDER_DISABLED' });
  });
});
