// Pure game rules. Lesson identities, quantities and scene choices come from data.
export function regroup(left, right, base = 10) {
  if (![left, right, base].every(Number.isInteger) || left < 0 || right < 0 || base < 2) {
    throw new Error('Counts must be non-negative integers and the base at least two.');
  }
  const needed = base - left;
  if (needed < 0 || right < needed) throw new Error('These groups cannot fill one frame.');
  return { left, right, needed, remainder: right - needed, base, total: left + right };
}

export function deliveryResult(groups, cargo) {
  if (!Number.isInteger(cargo) || cargo < 0 || cargo > groups.right) throw new Error('Invalid cargo');
  return { accepted: cargo === groups.needed, frame: groups.left + cargo,
    loose: groups.right - cargo, total: groups.total };
}

export function launchVelocity(distance, flightSeconds) {
  if (!(distance > 0 && flightSeconds > 0)) throw new Error('Positive distance and time required');
  return distance / flightSeconds;
}

export function makeProgress(levels) {
  if (!Array.isArray(levels) || levels.length < 1) throw new Error('At least one level is required');
  return { level: 0, mode: 'ready', completed: [], attempts: 0, paused: false, demo: false };
}

export function awardLevel(progress, { demo = false, mistakes = 0 } = {}) {
  if (demo || progress.demo || progress.completed.some(row => row.level === progress.level)) return false;
  progress.completed.push({ level: progress.level, stars: Math.max(1, 3 - mistakes), mistakes });
  return true;
}

export function answerQuestion(question, choice, previous = null) {
  if (!question.options.some(option => option.id === choice)) throw new Error('Unknown option');
  if (previous?.correct) return previous;
  const attempts = (previous?.attempts ?? 0) + 1;
  return { choice, correct: choice === question.answer, attempts,
    // A first miss never exposes the correct choice or explanation.
    feedback: choice === question.answer ? question.analysis :
      (attempts === 1 ? question.retry : question.hint),
    firstTryCorrect: attempts === 1 && choice === question.answer };
}

export function publicEvidence(progress, quiz, { demo = false } = {}) {
  if (demo) return null;
  return { kind: 'local-preview', games: progress.map(game => ({ id: game.id,
    completed: game.completed.map(row => ({ ...row })) })),
  quiz: Object.entries(quiz).map(([id, value]) => ({ id, correct: value.correct,
    attempts: value.attempts, firstTryCorrect: value.firstTryCorrect })),
  oralExplanation: '待观察', realWorldPractice: '待观察' };
}
