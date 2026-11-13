import React from 'react';

// กรอบจำลองระหว่างโหลดข้อมูล (แทนข้อความ "กำลังโหลด")
export const SkeletonBlock = ({ className = '' }) => <div className={`skeleton ${className}`} aria-hidden="true" />;

export const SkeletonCards = ({ count = 4, className = '' }) => (
  <div className={`grid grid-cols-2 xl:grid-cols-4 gap-4 ${className}`} role="status" aria-label="กำลังโหลด">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="rounded-lg border border-line bg-surface p-5 shadow-soft">
        <SkeletonBlock className="h-9 w-9" />
        <SkeletonBlock className="mt-5 h-9 w-24" />
        <SkeletonBlock className="mt-3 h-3 w-32" />
      </div>
    ))}
  </div>
);

export const SkeletonRows = ({ rows = 5, className = '' }) => (
  <div className={`space-y-3 ${className}`} role="status" aria-label="กำลังโหลด">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-4 rounded-lg border border-line bg-surface p-4 shadow-soft">
        <SkeletonBlock className="h-10 w-10 shrink-0" />
        <div className="flex-1 space-y-2">
          <SkeletonBlock className="h-4 w-2/3" />
          <SkeletonBlock className="h-3 w-1/3" />
        </div>
        <SkeletonBlock className="hidden h-7 w-20 sm:block" />
      </div>
    ))}
  </div>
);
