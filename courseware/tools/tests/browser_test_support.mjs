import { stat, statfs } from 'node:fs/promises';

// Set this only after the task receives its explicit shared-browser slot.
// This developer-test switch never skips a lesson's required G6/Native gates.
export const browserFixtureEnabled = (env = process.env) => env.MIRA_COURSEWARE_BROWSER_TESTS === '1';

export function browserFixtureOptions(options = {}, env = process.env) {
  return { ...options, skip: browserFixtureEnabled(env) ? false
    : 'browser fixture requires a scheduled slot and MIRA_COURSEWARE_BROWSER_TESTS=1' };
}

export async function requireBrowserFixtureResources({ env = process.env, statPath = stat, filesystem = statfs } = {}) {
  if (!browserFixtureEnabled(env)) throw new Error('Browser fixture is not explicitly opted in');
  if (!env.MIRA_TASK_TMPDIR) throw new Error('Run browser fixtures through tools/task_tmp.py');
  if ((await statPath(env.MIRA_TASK_TMPDIR)).mode & 0o077) throw new Error('Browser fixture workspace is not private');
  const disk = await filesystem(env.MIRA_TASK_TMPDIR);
  if (disk.bavail * disk.bsize < 5 * 1024 ** 3) throw new Error('Browser hold: fresh disk below 5 GiB');
}

export async function launchBrowserFixture(browserType, options, guardOptions) {
  await requireBrowserFixtureResources(guardOptions);
  return browserType.launch(options);
}
