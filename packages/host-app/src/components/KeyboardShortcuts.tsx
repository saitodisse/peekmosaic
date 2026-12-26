import { useEffect, type RefObject } from 'react';

const shortcuts = [
  {
    title: 'Catálogo',
    commands: [
      ['↑ / ↓', 'Fora da lista, selecione a primeira música. Nos Cards, siga a ordem das músicas, passando de uma coluna à outra. Na Tabela, vá à linha acima ou abaixo.'],
      ['← / →', 'Mude de coluna nos Cards ou de página na Tabela. Nas bordas dos Cards, as setas também mudam de página.'],
      ['Enter', 'Abra a música selecionada.'],
      ['Home / End', 'Vá à primeira ou à última página.'],
      ['Page Up / Page Down', 'Volte ou avance uma página por vez.'],
      ['Esc', 'Limpe a busca.'],
    ],
  },
  {
    title: 'Leitura da cifra',
    commands: [
      ['← / →', 'Abra a música anterior ou a próxima, passando para outra página nas bordas da lista.'],
      ['Ctrl + ← / →', 'Troque a versão da mesma música.'],
      ['− / +', 'Diminua ou aumente o tamanho da cifra.'],
      ['[ / ]', 'Desça ou suba um semitom.'],
      ['Esc', 'Volte à lista.'],
    ],
  },
] as const;

export function KeyboardShortcuts({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.repeat || event.isComposing || event.metaKey || event.defaultPrevented) return;
      if ((event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph')) return;
      const dialog = dialogRef.current;
      const target = event.target instanceof Element ? event.target : null;
      if (!dialog || target?.closest('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])')) return;
      if (!dialog.open && document.querySelector('dialog[open], [aria-modal="true"]')) return;

      event.preventDefault();
      if (dialog.open) dialog.close();
      else dialog.showModal();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [dialogRef]);

  return (
    <dialog ref={dialogRef} className="host-shortcuts-dialog" aria-labelledby="host-shortcuts-title"
      onKeyDown={(event) => { if (event.key !== '?') event.stopPropagation(); }}>
      <header>
        <h2 id="host-shortcuts-title">Atalhos de teclado</h2>
        <button type="button" onClick={() => dialogRef.current?.close()}>Fechar</button>
      </header>
      <p>Use <kbd>?</kbd> para abrir ou fechar esta ajuda.</p>
      {shortcuts.map(({ title, commands }) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {commands.map(([key, action]) => (
              <div key={key}>
                <dt><kbd>{key}</kbd></dt>
                <dd>{action}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </dialog>
  );
}
