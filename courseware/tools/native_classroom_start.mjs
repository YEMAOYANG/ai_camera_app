// A compact Student Web classroom may hide its navigation sidebar.
export async function waitForNativeClassroomStart(frame, { timeout = 20000 } = {}) {
  const splash = frame.getByRole('button', { name: '开始上课', exact: true });
  const rendered = frame.locator('[data-mira-rendered-scene]:visible').first();
  await splash.or(rendered).first().waitFor({ state: 'visible', timeout });
  if (await splash.isVisible()) {
    await splash.click({ timeout });
    return 'start-button';
  }
  if (!await rendered.isVisible()) throw new Error('Native classroom has no visible rendered scene');
  return 'rendered-classroom';
}
