import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ARTIST_SIMILARITY_MAX_BYTES,
  normalizeArtistSearch,
  parseArtistSimilarityMatrix,
  similarityPair,
} from './artist-similarity-data';
import type { ArtistSimilarityMatrix, SimilarityPair } from './artist-similarity-data';
import {
  readStoredArtistSimilarity,
  removeArtistSimilarity,
  saveArtistSimilarity,
} from './artist-similarity-store';
import './artist-similarity.css';

const countFormat = new Intl.NumberFormat('pt-BR');
const scoreFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

function initialArtist() {
  const params = new URLSearchParams(window.location.search);
  return params.get('artist') ?? params.get('q') ?? '';
}

function writeAnchorToUrl(value: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete('q');
  if (value.trim()) url.searchParams.set('artist', value.trim());
  else url.searchParams.delete('artist');
  url.hash = '/';
  window.history.replaceState(null, '', url);
}

function resolveArtist(matrix: ArtistSimilarityMatrix, value: string) {
  const normalized = normalizeArtistSearch(value);
  if (!normalized) return undefined;
  return matrix.artists.find((artist) => normalizeArtistSearch(artist.name) === normalized);
}

function pairFor(matrix: ArtistSimilarityMatrix, firstSlug: string | undefined, secondSlug: string | undefined) {
  if (!firstSlug || !secondSlug || firstSlug === secondSlug) return undefined;
  return similarityPair(matrix, firstSlug, secondSlug);
}

function SimilarityValue({ pair }: { pair?: SimilarityPair }) {
  if (!pair) return <span className="pm-similarity-empty">Escolha dois artistas</span>;
  if (pair.status === 'insufficient' || pair.similarity === null) {
    return <div className="pm-similarity-insufficient"><strong>Sem nota</strong><span>Evidência insuficiente para comparar este par.</span></div>;
  }
  return <div className="pm-similarity-score" aria-label={`Similaridade ${scoreFormat.format(pair.similarity)} de 100`}>
    <strong>{scoreFormat.format(pair.similarity)}</strong><span>/ 100</span>
    <div className="pm-score-track" role="progressbar" aria-label="Similaridade musical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pair.similarity}>
      <span style={{ width: `${pair.similarity}%` }} />
    </div>
  </div>;
}

export function ArtistSimilarityApp() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [matrix, setMatrix] = useState<ArtistSimilarityMatrix | null>(null);
  const [fileName, setFileName] = useState('');
  const [anchorValue, setAnchorValue] = useState(initialArtist);
  const [compareValue, setCompareValue] = useState('');
  const [listFilter, setListFilter] = useState('');
  const [visiblePairCount, setVisiblePairCount] = useState(100);
  const [hydrating, setHydrating] = useState(true);
  const [working, setWorking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void readStoredArtistSimilarity().then((saved) => {
      if (!active || !saved) return;
      const imported = parseArtistSimilarityMatrix(saved.json);
      setMatrix(imported);
      setFileName(saved.fileName);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível recuperar a matriz salva.');
    }).finally(() => {
      if (active) setHydrating(false);
    });
    return () => { active = false; };
  }, []);

  const anchor = matrix ? resolveArtist(matrix, anchorValue) : undefined;
  const compared = matrix ? resolveArtist(matrix, compareValue) : undefined;
  const selectedPair = useMemo(() => matrix ? pairFor(matrix, anchor?.slug, compared?.slug) : undefined,
    [anchor?.slug, compared?.slug, matrix]);
  const relatedPairs = useMemo(() => {
    if (!matrix || !anchor) return [];
    return (matrix.pairsByArtist.get(anchor.slug) ?? [])
      .map((pair) => ({ pair, artist: matrix.artistsBySlug.get(pair.a === anchor.slug ? pair.b : pair.a)! }))
      .filter(({ artist }) => normalizeArtistSearch(artist.name).includes(normalizeArtistSearch(listFilter)))
      .sort((first, second) => {
        const firstScore = first.pair.similarity;
        const secondScore = second.pair.similarity;
        if (firstScore === null && secondScore !== null) return 1;
        if (firstScore !== null && secondScore === null) return -1;
        return (secondScore ?? 0) - (firstScore ?? 0) || first.artist.name.localeCompare(second.artist.name, 'pt-BR');
      });
  }, [anchor, listFilter, matrix]);

  async function importFile(file?: File) {
    if (!file) return;
    setError('');
    setNotice('');
    if (file.size > ARTIST_SIMILARITY_MAX_BYTES) {
      setError('O arquivo excede o limite de 128 MiB.');
      return;
    }
    setWorking(true);
    try {
      const bytes = await file.arrayBuffer();
      const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const imported = parseArtistSimilarityMatrix(json);
      await saveArtistSimilarity({ fileName: file.name, importedAt: new Date().toISOString(), json });
      setMatrix(imported);
      setFileName(file.name);
      setCompareValue('');
      setListFilter('');
      setVisiblePairCount(100);
      setNotice(`${countFormat.format(imported.pairsByKey.size)} pares carregados. A matriz ficará neste navegador.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível abrir este arquivo.');
    } finally {
      setWorking(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function clearMatrix() {
    setError('');
    try {
      await removeArtistSimilarity();
      setMatrix(null);
      setFileName('');
      setAnchorValue('');
      setCompareValue('');
      setVisiblePairCount(100);
      writeAnchorToUrl('');
      setNotice('Matriz removida deste navegador.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível remover a matriz salva.');
    }
  }

  function chooseAnchor(value: string) {
    setAnchorValue(value);
    setListFilter('');
    setVisiblePairCount(100);
    writeAnchorToUrl(value);
  }

  function choosePair(slug: string) {
    const artist = matrix?.artistsBySlug.get(slug);
    if (artist) setCompareValue(artist.name);
  }

  const scoredShare = matrix && matrix.pairsByKey.size > 0
    ? matrix.scoredPairs / matrix.pairsByKey.size * 100
    : 0;
  const formatDate = (value: string) => dateTimeFormat.format(new Date(value));

  return <div className="pm-similarity-app">
    <header className="pm-similarity-header">
      <a className="pm-similarity-wordmark" href="/" aria-label="PeekMosaic, comparações">
        <span aria-hidden="true" className="pm-wordmark-mark">P<span>·</span>M</span>
        <span>PeekMosaic<small>ESTÚDIO DE SIMILARIDADE</small></span>
      </a>
      <div className="pm-header-state" role="status" aria-label={hydrating ? 'Abrindo arquivo local' : matrix ? 'Matriz disponível neste dispositivo' : 'Nenhuma matriz carregada'}>
        <span className={`pm-state-dot${matrix ? ' is-ready' : ''}`} aria-hidden="true" />
        <span>{hydrating ? 'Abrindo arquivo local' : matrix ? 'Matriz disponível neste dispositivo' : 'Nenhuma matriz carregada'}</span>
      </div>
      {matrix && <button className="pm-button pm-button-muted" type="button" disabled={working} onClick={() => fileInputRef.current?.click()}>
        Substituir matriz
      </button>}
    </header>

    <main className="pm-similarity-main">
      <section className="pm-intro">
        <p className="pm-kicker">Artist similarity · modo full</p>
        <h1>Compare o que aproxima <em>dois artistas.</em></h1>
        <p className="pm-intro-copy">Uma matriz única de pares, pronta para consultar. As notas vêm da avaliação musical e mantêm os vínculos documentados junto das fontes.</p>
      </section>

      {error && <div className="pm-feedback is-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Fechar erro">×</button></div>}
      {notice && <div className="pm-feedback" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Fechar mensagem">×</button></div>}

      {!matrix ? <section className={`pm-import-panel${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          if (Array.from(event.dataTransfer.types).includes('Files')) {
            event.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setDragging(false);
          void importFile(event.dataTransfer.files[0]);
        }}>
        <div className="pm-import-copy">
          <span className="pm-file-glyph" aria-hidden="true">JSON</span>
          <p className="pm-kicker">Sua matriz, no seu navegador</p>
          <h2>Abra a comparação completa.</h2>
          <p>Importe o arquivo <code>artist-similarity.v1.json</code> gerado pelo scraper. A matriz é validada antes de ser salva localmente.</p>
          <button type="button" className="pm-button pm-button-primary" disabled={working || hydrating} onClick={() => fileInputRef.current?.click()}>
            {working ? 'Validando matriz…' : 'Selecionar arquivo JSON'}
          </button>
          <span className="pm-import-support">UTF‑8 JSON · matriz completa · até 128 MiB</span>
        </div>
        <div className="pm-import-diagram" aria-hidden="true">
          <span className="pm-diagram-node node-a">Artista A</span>
          <span className="pm-diagram-node node-b">Artista B</span>
          <span className="pm-diagram-line" />
          <span className="pm-diagram-mark">0 — 100</span>
          <span className="pm-diagram-caption">UM PAR · UMA NOTA · FONTES</span>
        </div>
      </section> : <>
        <section className="pm-matrix-overview" aria-label="Resumo da matriz">
          <div className="pm-overview-heading">
            <span className="pm-kicker">Matriz validada</span>
            <strong title={fileName}>{fileName}</strong>
          </div>
          <dl className="pm-matrix-stats">
            <div><dt>Artistas</dt><dd>{countFormat.format(matrix.artists.length)}</dd></div>
            <div><dt>Pares completos</dt><dd>{countFormat.format(matrix.pairsByKey.size)}</dd></div>
            <div><dt>Com nota</dt><dd>{scoreFormat.format(scoredShare)}<small>%</small></dd></div>
            <div><dt>Modelo</dt><dd className="pm-model-value">{matrix.source.modelVersion ?? matrix.source.model}</dd></div>
          </dl>
          <p className="pm-matrix-generated">Gerada em {formatDate(matrix.generatedAt)} · armazenada neste dispositivo</p>
        </section>

        <section className="pm-compare-section" aria-labelledby="compare-title">
          <div className="pm-section-heading">
            <div><p className="pm-kicker">Sala de comparação</p><h2 id="compare-title">Selecione um par.</h2></div>
            <span className="pm-pair-index">{countFormat.format(matrix.pairsByKey.size)} pares disponíveis</span>
          </div>
          <div className="pm-pair-controls">
            <label className="pm-artist-field">
              <span>Artista de referência</span>
              <input type="search" list="pm-artists" value={anchorValue} onChange={(event) => chooseAnchor(event.target.value)} placeholder="Busque pelo nome do artista" autoComplete="off" />
            </label>
            <button className="pm-swap-button" type="button" aria-label="Inverter artistas" disabled={!anchorValue || !compareValue}
              onClick={() => { const previous = anchorValue; chooseAnchor(compareValue); setCompareValue(previous); }}>↔</button>
            <label className="pm-artist-field">
              <span>Artista para comparar</span>
              <input type="search" list="pm-artists" value={compareValue} onChange={(event) => setCompareValue(event.target.value)} placeholder="Busque outro artista" autoComplete="off" />
            </label>
            <datalist id="pm-artists">{matrix.artists.map((artist) => <option key={artist.slug} value={artist.name} />)}</datalist>
          </div>

          <div className="pm-comparison-result" aria-live="polite">
            <div className="pm-comparison-names">
              <span>{anchor?.name ?? (anchorValue || 'Artista A')}</span>
              <span className="pm-comparison-join" aria-hidden="true">×</span>
              <span>{compared?.name ?? (compareValue || 'Artista B')}</span>
            </div>
            <SimilarityValue pair={selectedPair} />
            {anchorValue && !anchor && <p className="pm-field-note">Escolha um artista desta matriz.</p>}
            {compareValue && !compared && <p className="pm-field-note">Escolha um artista desta matriz.</p>}
            {anchor && compared && anchor.slug === compared.slug && <p className="pm-field-note">Escolha dois artistas diferentes.</p>}
            {selectedPair && <div className="pm-pair-meta">
              <span>{selectedPair.status === 'scored' ? 'Nota do modelo' : 'Evidência insuficiente'}</span>
              {anchor?.source && <a href={anchor.source.url} target="_blank" rel="noreferrer">
                Origem da ficha · {anchor.name}<small>Coletada em {formatDate(anchor.source.collectedAt)}</small>
              </a>}
              {compared?.source && <a href={compared.source.url} target="_blank" rel="noreferrer">
                Origem da ficha · {compared.name}<small>Coletada em {formatDate(compared.source.collectedAt)}</small>
              </a>}
              {selectedPair.evidence?.map((item, index) => <a key={`${item.url}-${index}`} href={item.url} target="_blank" rel="noreferrer">
                {item.detail || item.kind.replaceAll('_', ' ')}{item.collectedAt && <small>{formatDate(item.collectedAt)}</small>}
              </a>)}
              {selectedPair.status === 'scored' && !selectedPair.evidence?.length && <span>Este par não tem vínculo documental registrado.</span>}
            </div>}
          </div>
        </section>

        <section className="pm-related-section" aria-labelledby="related-title">
          <div className="pm-related-heading">
            <div><p className="pm-kicker">Ranking de similaridade</p><h2 id="related-title">{anchor ? `Artistas mais parecidos com ${anchor.name}` : 'Encontre um artista para começar'}</h2></div>
            {anchor && <label className="pm-list-search"><span className="sr-only">Filtrar artistas comparados</span><input type="search" value={listFilter} onChange={(event) => setListFilter(event.target.value)} placeholder="Filtrar lista" /></label>}
          </div>
          {!anchor ? <div className="pm-empty-pairs"><span aria-hidden="true">↗</span><p>Selecione um artista no campo de referência para ver as notas contra todo o catálogo.</p></div>
            : <>
              <p className="pm-list-summary">{countFormat.format(relatedPairs.length)} artistas · maior similaridade primeiro · pares sem nota no final</p>
              <div className="pm-pairs-table-wrap" role="region" aria-label={`Ranking de artistas mais parecidos com ${anchor.name}`} tabIndex={0}>
                <table className="pm-pairs-table">
                  <thead><tr><th scope="col">Artista</th><th scope="col">Similaridade</th><th scope="col">Evidência</th><th scope="col">Abrir comparação</th></tr></thead>
                  <tbody>{relatedPairs.slice(0, visiblePairCount).map(({ pair, artist }) => <tr key={artist.slug} aria-current={compared?.slug === artist.slug ? 'true' : undefined}>
                    <th scope="row"><button className="pm-artist-link" type="button" onClick={() => choosePair(artist.slug)}>{artist.name}<small>{artist.slug}</small></button></th>
                    <td>{pair.status === 'scored' && pair.similarity !== null
                      ? <span className="pm-table-score">{scoreFormat.format(pair.similarity)}<small>/100</small></span>
                      : <span className="pm-table-insufficient">Sem evidência</span>}</td>
                    <td>{pair.evidence?.length
                      ? <span className="pm-evidence-count">{pair.evidence.length} {pair.evidence.length === 1 ? 'vínculo' : 'vínculos'}</span>
                      : <span className="pm-evidence-none">—</span>}</td>
                    <td><button type="button" className="pm-open-pair" aria-label={`Comparar ${anchor.name} e ${artist.name}`} onClick={() => choosePair(artist.slug)}>↗</button></td>
                  </tr>)}</tbody>
                </table>
                {relatedPairs.length === 0 && <p className="pm-empty-pairs">Nenhum artista corresponde ao filtro.</p>}
                {visiblePairCount < relatedPairs.length && <div className="pm-list-footer">
                  <span>Exibindo {countFormat.format(visiblePairCount)} de {countFormat.format(relatedPairs.length)} pares.</span>
                  <button type="button" onClick={() => setVisiblePairCount((count) => count + 100)}>Mostrar mais pares</button>
                </div>}
              </div>
            </>}
        </section>
      </>}

      <footer className="pm-similarity-footer">
        <span>PeekMosaic · Comparação de artistas</span>
        {matrix && <button type="button" onClick={() => void clearMatrix()} disabled={working}>Remover matriz deste dispositivo</button>}
      </footer>
    </main>
    <input ref={fileInputRef} className="pm-visually-hidden" type="file" aria-label="Arquivo JSON da matriz completa de artistas"
      accept=".json,application/json" onChange={(event) => void importFile(event.currentTarget.files?.[0])} />
  </div>;
}
