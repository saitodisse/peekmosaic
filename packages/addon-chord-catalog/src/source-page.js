export function publicUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value, base);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* An optional malformed URL should not block an import. */ }
  return undefined;
}

export function scraperAlbumCover(imageUrl) {
  if (typeof imageUrl !== 'string') return undefined;
  const cover = /^https:\/\/([a-z\d.-]+\.sscdn\.co)\/letras\/\d+x\d+\/albuns\/([a-z\d/_-]+\.[a-z\d]+)(?:[?#].*)?$/i.exec(imageUrl);
  if (cover) return `https://${cover[1]}/letras/360x360/albuns/${cover[2]}`;
}

export function sourcePageMetadata(page, sourceUrl) {
  const canonicalUrl = publicUrl(page?.canonicalUrl, sourceUrl);
  const imageUrl = publicUrl(page?.imageUrl, canonicalUrl ?? sourceUrl);
  const metadata = {
    ...(canonicalUrl ? { canonicalUrl } : {}),
    ...(imageUrl ? { imageUrl } : {}),
  };
  for (const field of ['language', 'title', 'extractionSelector']) {
    if (typeof page?.[field] === 'string' && page[field].trim()) metadata[field] = page[field];
  }
  if (typeof page?.structuredVersionFound === 'boolean') metadata.structuredVersionFound = page.structuredVersionFound;
  return metadata;
}

export function youtubeVideo(value) {
  // Earlier imports stored just the ID.
  let youtubeId = typeof value === 'string' ? value : value?.youtubeId;
  if (typeof youtubeId !== 'string' || !/^[\w-]{11}$/.test(youtubeId)) {
    const href = publicUrl(value?.url);
    if (!href) return undefined;
    const url = new URL(href);
    if (url.hostname === 'youtu.be') youtubeId = url.pathname.slice(1);
    else if (['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname) && url.pathname === '/watch') {
      youtubeId = url.searchParams.get('v');
    } else return undefined;
    if (typeof youtubeId !== 'string' || !/^[\w-]{11}$/.test(youtubeId)) return undefined;
  }
  return { youtubeId, url: `https://www.youtube.com/watch?v=${youtubeId}` };
}

export function sourceVideos(videos) {
  const music = youtubeVideo(videos?.music);
  const lesson = youtubeVideo(videos?.lesson);
  return music || lesson ? { ...(music ? { music } : {}), ...(lesson ? { lesson } : {}) } : undefined;
}
