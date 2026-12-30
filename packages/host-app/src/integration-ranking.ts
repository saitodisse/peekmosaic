import type { RankingContribution, RankingItem } from './repertorio-integration';

type ContributionSource = Pick<RankingItem, 'songId' | 'contributions'>;

export function chooserNamesBySong(items: ContributionSource[], authorized: boolean): Map<string, string[]> {
  if (!authorized) return new Map();
  const result = new Map<string, string[]>();
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
  for (const item of items) {
    const names = (item.contributions ?? [])
      .filter((contribution: RankingContribution) => contribution.choice === 'vote')
      .map(({ name }) => name)
      .sort((left, right) => collator.compare(left, right));
    if (names.length) result.set(item.songId, names);
  }
  return result;
}
