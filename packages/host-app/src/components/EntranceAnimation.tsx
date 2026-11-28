import { useState } from 'react';

export function EntranceAnimation() {
  const [state, setState] = useState<'loading' | 'playing' | 'done'>('loading');
  if (state === 'done') return null;

  return (
    <div
      className="host-entrance"
      aria-hidden="true"
      data-playing={state === 'playing' || undefined}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setState('done');
      }}
    >
      <img
        src="/logos/main.png"
        alt=""
        width="1594"
        height="987"
        onLoad={() => setState('playing')}
        onError={() => setState('done')}
      />
    </div>
  );
}
