import { publishedReleaseDate } from '../local-manifest-suggestions';

export function AddonReleaseDate({ manifestUrl }: { manifestUrl: string }) {
  const date = publishedReleaseDate(manifestUrl);
  if (!date) return null;
  const [year, month, day] = date.split('-');
  return (
    <time dateTime={date} title="Release date" style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', whiteSpace: 'nowrap' }}>
      {day}/{month}/{year}
    </time>
  );
}
