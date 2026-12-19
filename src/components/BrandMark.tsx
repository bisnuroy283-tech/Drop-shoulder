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
        className={`${dims} shrink-0 bg-[#0b1120] border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 64 64" className="w-4/5 h-4/5">
          <polygon points="32,12 52,22 32,32 12,22" fill="#f97316" />
          <polygon points="12,24 31,33.5 31,43 12,33.5" fill="#ea580c" />
          <polygon points="33,33.5 52,24 52,33.5 33,43" fill="#fb923c" />
          <polygon points="12,36 22,41 22,50 12,45" fill="#c2410c" />
          <polygon points="24,42 31,45.5 31,54.5 24,51" fill="#ea580c" />
          <polygon points="33,45.5 52,36 52,45 33,54.5" fill="#fdba74" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 bg-[#0b1120] border border-slate-200 dark:border-slate-700 overflow-hidden`}
    >
      <img
        src="/pwa-512x512.png"
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};
