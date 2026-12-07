/** Local operator entry point. Reads one JSON request from stdin; never mints an owner. */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { prepareMissingLockedQuiz, runMissingLockedQuiz, prepareRejectedReviewedFrozenSpeechRepair, runRejectedReviewedFrozenSpeechRepair, prepareRejectedQuizLockedQuestionReview, runRejectedQuizLockedQuestionReview, prepareRejectedCurrentHtmlPreserveSpeechRepair, runRejectedCurrentHtmlPreserveSpeechRepair, prepareRejectedCurrentSlideRepair, runRejectedCurrentSlideRepair, prepareRejectedCurrentHtmlRepair, runRejectedCurrentHtmlRepair, prepareRejectedDerivedActionContentRepair, runRejectedDerivedActionContentRepair, prepareRejectedDerivedSpeechRepair, runRejectedDerivedSpeechRepair, prepareRejectedQuizFrozenSpeechRepair, runRejectedQuizFrozenSpeechRepair, prepareRejectedFrozenSpeechRepair, runRejectedFrozenSpeechRepair, prepareRejectedSceneRepair, runRejectedSceneRepair, prepareSavedSceneRepair, runSavedSceneRepair, prepareRejectedQuizRepair, runRejectedQuizRepair, prepareRejectedSlideRepair, runRejectedSlideRepair, prepareSavedSlideSpotlightRepair, runSavedSlideSpotlightRepair, prepareSavedSlideStaticRepair, runSavedSlideStaticRepair, prepareRejectedQuizPicturesRepair, runRejectedQuizPicturesRepair } from '../lib/server/mira-textbook-rejected-scene-repair';

async function main() {
  const mode = process.argv[2];
  if (!['prepare-missing-locked-quiz', 'run-missing-locked-quiz', 'prepare-reviewed-frozen-speech', 'run-reviewed-frozen-speech', 'prepare-quiz-locked-question-review', 'run-quiz-locked-question-review', 'prepare-current-html-preserve-speech', 'run-current-html-preserve-speech', 'prepare-current-slide', 'run-current-slide', 'prepare-current-html', 'run-current-html', 'prepare-derived-action-content', 'run-derived-action-content', 'prepare-derived-speech', 'run-derived-speech', 'prepare-quiz-frozen-speech', 'run-quiz-frozen-speech', 'prepare-frozen-speech', 'run-frozen-speech', 'prepare', 'run', 'prepare-saved', 'run-saved', 'prepare-quiz', 'run-quiz', 'prepare-quiz-pictures', 'run-quiz-pictures', 'prepare-slide', 'run-slide', 'prepare-saved-slide', 'run-saved-slide', 'prepare-saved-static', 'run-saved-static'].includes(mode)) throw new Error('Usage: repair-textbook-rejected-scene.ts prepare-missing-locked-quiz|run-missing-locked-quiz|prepare-reviewed-frozen-speech|run-reviewed-frozen-speech|prepare-quiz-locked-question-review|run-quiz-locked-question-review|prepare-current-html-preserve-speech|run-current-html-preserve-speech|prepare-current-slide|run-current-slide|prepare-current-html|run-current-html|prepare-derived-action-content|run-derived-action-content|prepare-derived-speech|run-derived-speech|prepare-quiz-frozen-speech|run-quiz-frozen-speech|prepare-frozen-speech|run-frozen-speech|prepare|run|prepare-saved|run-saved|prepare-quiz|run-quiz|prepare-quiz-pictures|run-quiz-pictures|prepare-slide|run-slide|prepare-saved-slide|run-saved-slide|prepare-saved-static|run-saved-static < request.json');
  let body = '';
  for await (const chunk of process.stdin) { body += chunk; if (body.length > 1024 * 1024) throw new Error('INPUT_TOO_LARGE'); }
  const request = JSON.parse(body);
  const connectionString = process.env.MIRA_OPENMAIC_AGENT_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error('EXISTING_DATABASE_CONFIGURATION_REQUIRED');
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const env = { pool, dataDir: path.resolve('data') };
    const result = mode === 'prepare-missing-locked-quiz'
      ? await prepareMissingLockedQuiz(request, env)
      : mode === 'run-missing-locked-quiz'
        ? await runMissingLockedQuiz(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-reviewed-frozen-speech'
      ? await prepareRejectedReviewedFrozenSpeechRepair(request, env)
      : mode === 'run-reviewed-frozen-speech'
        ? await runRejectedReviewedFrozenSpeechRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-quiz-locked-question-review'
      ? await prepareRejectedQuizLockedQuestionReview(request, env)
      : mode === 'run-quiz-locked-question-review'
        ? await runRejectedQuizLockedQuestionReview(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-current-html-preserve-speech'
      ? await prepareRejectedCurrentHtmlPreserveSpeechRepair(request, env)
      : mode === 'run-current-html-preserve-speech'
        ? await runRejectedCurrentHtmlPreserveSpeechRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-current-slide'
      ? await prepareRejectedCurrentSlideRepair(request, env)
      : mode === 'run-current-slide'
        ? await runRejectedCurrentSlideRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-current-html'
      ? await prepareRejectedCurrentHtmlRepair(request, env)
      : mode === 'run-current-html'
        ? await runRejectedCurrentHtmlRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-derived-action-content'
        ? await prepareRejectedDerivedActionContentRepair(request, env)
      : mode === 'run-derived-action-content'
        ? await runRejectedDerivedActionContentRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-derived-speech'
      ? await prepareRejectedDerivedSpeechRepair(request, env)
      : mode === 'run-derived-speech'
        ? await runRejectedDerivedSpeechRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-quiz-frozen-speech'
      ? await prepareRejectedQuizFrozenSpeechRepair(request, env)
      : mode === 'run-quiz-frozen-speech'
        ? await runRejectedQuizFrozenSpeechRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-frozen-speech'
      ? await prepareRejectedFrozenSpeechRepair(request, env)
      : mode === 'run-frozen-speech'
        ? await runRejectedFrozenSpeechRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare'
      ? await prepareRejectedSceneRepair(request, env)
      : mode === 'prepare-saved-static'
        ? await prepareSavedSlideStaticRepair(request, env)
        : mode === 'run-saved-static'
          ? await runSavedSlideStaticRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-saved-slide'
        ? await prepareSavedSlideSpotlightRepair(request, env)
        : mode === 'run-saved-slide'
          ? await runSavedSlideSpotlightRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-slide'
        ? await prepareRejectedSlideRepair(request, env)
        : mode === 'run-slide'
          ? await runRejectedSlideRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-quiz-pictures'
        ? await prepareRejectedQuizPicturesRepair(request, env)
        : mode === 'run-quiz-pictures'
          ? await runRejectedQuizPicturesRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
      : mode === 'prepare-quiz'
        ? await prepareRejectedQuizRepair(request, env)
        : mode === 'run-quiz'
          ? await runRejectedQuizRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
          : mode === 'prepare-saved'
        ? await prepareSavedSceneRepair(request, env)
        : mode === 'run-saved'
          ? await runSavedSceneRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env)
          : await runRejectedSceneRepair(JSON.parse(await fs.readFile(request.planPath, 'utf8')), request.approvedPlanSha256, env);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } finally { await pool.end(); }
}
main().catch(error => {
  // Driver errors can contain connection or row data. Only expose known guard/operator codes.
  const message = String(error?.message ?? '');
  process.stderr.write(JSON.stringify({ error: /^(TEXTBOOK_REPAIR_|TEXTBOOK_SCENE_)[A-Z0-9_]+$/.test(message) ? message : 'LOCAL_REPAIR_FAILED_NO_AUTOMATIC_RETRY' }) + '\n');
  process.exitCode = 1;
});
