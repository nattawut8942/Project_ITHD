import React from 'react';

// สถานะว่างที่มีคำอธิบายและปุ่มทำต่อ (แทนข้อความว่างเปล่า)
export default function EmptyState({ icon: Icon, title, description, actionLabel, onAction, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center px-6 py-12 ${className}`}>
      {Icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-100 text-indigo-600 shadow-soft">
          <Icon className="h-7 w-7" aria-hidden="true" />
        </div>
      )}
      <p className="text-sm font-bold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-muted">{description}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-ink px-4 py-2 text-xs font-bold text-white shadow-soft transition-transform hover:-translate-y-0.5 hover:bg-ink-soft active:translate-y-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
