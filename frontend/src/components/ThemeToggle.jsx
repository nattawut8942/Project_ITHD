import React, { useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { getTheme, setTheme } from '../utils/theme';

export default function ThemeToggle({ className = '' }) {
  const [mode, setMode] = useState(getTheme);
  const next = mode === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => { setTheme(next); setMode(next); }}
      aria-label={next === 'dark' ? 'เปลี่ยนเป็นโหมดมืด' : 'เปลี่ยนเป็นโหมดสว่าง'}
      title={next === 'dark' ? 'โหมดมืด' : 'โหมดสว่าง'}
      className={`flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:text-ink ${className}`}
    >
      {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
