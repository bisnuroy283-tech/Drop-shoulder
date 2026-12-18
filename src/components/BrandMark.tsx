import React, { useState } from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  alt?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  alt = 'Brick Kiln Ledger Emblem',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-16 h-16 rounded-2xl'
      : size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : 'w-9 h-9 rounded-xl';

  if (imgFailed) {
    return (
      <div
        className={`${dims} shrink-0 bg-slate-900 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="w-3/4 h-3/4">
          <polygon points="14,5 18,5 20,17 12,17" fill="#e2e8f0" />
          <rect x="6" y="19" width="9" height="4" rx="1" fill="#ea580c" />
          <rect x="17" y="19" width="9" height="4" rx="1" fill="#f97316" />
          <rect x="10" y="24" width="12" height="4" rx="1" fill="#c2410c" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden`}
    >
      <img
        src="/src/assets/images/brick_kiln_emblem_1797580322561.jpg"
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};
