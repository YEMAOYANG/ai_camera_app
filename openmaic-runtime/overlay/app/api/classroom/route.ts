import { type NextRequest } from 'next/server';
import { randomUUID } from 'crypto';
import { apiSuccess, apiError, API_ERROR_CODES } from '@/lib/server/api-response';
import {
  buildRequestOrigin,
  isValidClassroomId,
  persistClassroom,
  readClassroom,
} from '@/lib/server/classroom-storage';
import { createLogger } from '@/lib/logger';
import { readFrozenPreview } from '@/lib/server/mira-textbook-preview-quiz';
import { courseStorageVersion, CourseStorageWriteConflict } from '@/lib/server/course-storage-registry';

const log = createLogger('Classroom API');

export async function POST(request: NextRequest) {
  let stageId: string | undefined;
  let sceneCount: number | undefined;
  try {
    const body = await request.json();
    const { stage, scenes } = body;
    stageId = stage?.id;
    sceneCount = scenes?.length;

    if (!stage || !scenes) {
      return apiError(
        API_ERROR_CODES.MISSING_REQUIRED_FIELD,
        400,
        'Missing required fields: stage, scenes',
      );
    }

    const id = stage.id || randomUUID();
    const baseUrl = buildRequestOrigin(request);

    const match = request.headers.get('if-match') ?? undefined;
    if (match !== undefined && !/^[a-f0-9]{64}$/.test(match))
      return apiError(API_ERROR_CODES.INVALID_REQUEST, 409, 'Classroom version is required');
    const persisted = await persistClassroom({ id, stage: { ...stage, id }, scenes }, baseUrl, match);

    const response = apiSuccess({ id: persisted.id, url: persisted.url }, 201);
    const version = courseStorageVersion(persisted);
    if (version) response.headers.set('X-Mira-File-Sha256', version.sha256);
    return response;
  } catch (error) {
    if (error instanceof CourseStorageWriteConflict)
      return apiError(API_ERROR_CODES.INVALID_REQUEST, 409, 'Classroom changed; read the current version before editing');
    log.error(
      `Classroom storage failed [stageId=${stageId ?? 'unknown'}, scenes=${sceneCount ?? 0}]:`,
      error,
    );
    return apiError(
      API_ERROR_CODES.INTERNAL_ERROR,
      500,
      'Failed to store classroom',
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get('id');

    if (!id) {
      return apiError(
        API_ERROR_CODES.MISSING_REQUIRED_FIELD,
        400,
        'Missing required parameter: id',
      );
    }

    if (!isValidClassroomId(id)) {
      return apiError(API_ERROR_CODES.INVALID_REQUEST, 400, 'Invalid classroom id');
    }

    const classroom = await readClassroom(id);
    if (!classroom) {
      return apiError(API_ERROR_CODES.INVALID_REQUEST, 404, 'Classroom not found');
    }

    if (request.nextUrl.searchParams.get('presentation') === 'private-preview') {
      if (!['localhost', '127.0.0.1', '[::1]'].includes(request.nextUrl.hostname))
        return apiError(API_ERROR_CODES.INVALID_REQUEST, 403, 'Private preview requires local runtime');
      const verified = await readFrozenPreview(id);
      return apiSuccess({ classroom: { ...verified.room, stage: { ...verified.room.stage,
        miraTextbookPreviewNarration: true, miraTextbookPreviewQuiz: true } } });
    }
    const response = apiSuccess({ classroom });
    const version = courseStorageVersion(classroom);
    if (version) response.headers.set('X-Mira-File-Sha256', version.sha256);
    return response;
  } catch (error) {
    log.error(
      `Classroom retrieval failed [id=${request.nextUrl.searchParams.get('id') ?? 'unknown'}]:`,
      error,
    );
    return apiError(
      API_ERROR_CODES.INTERNAL_ERROR,
      500,
      'Failed to retrieve classroom',
      error instanceof Error ? error.message : String(error),
    );
  }
}
