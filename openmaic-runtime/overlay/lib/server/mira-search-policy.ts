/** Exact reviewed search adapters that can account for a Mira paid budget. */
export function isMiraMeteredSearchProvider(providerId: string): boolean {
  return ['brave', 'baidu'].includes(providerId);
}
