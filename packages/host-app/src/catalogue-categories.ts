import type { SearchResultRow } from './search';

export function categoryKey(label: string) {
  return label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function catalogueCategory(result: SearchResultRow) {
  return result.displayFields?.find(({ id }) => id === 'category')?.value.trim() ?? '';
}

export function catalogueCategories(labels: Iterable<string>) {
  const categories = new Map<string, string>();
  for (const label of labels) {
    const key = categoryKey(label);
    if (key && !categories.has(key)) categories.set(key, label);
  }
  return [...categories.values()].sort((left, right) => left.localeCompare(right, 'pt-BR'));
}
