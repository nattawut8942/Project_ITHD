// โหมดสี: 'light' | 'dark' จำไว้ในเบราว์เซอร์ของผู้ใช้แต่ละคน
const KEY = 'ithd-theme';

export const getTheme = () => {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

export const applyTheme = (mode) => {
  document.documentElement.classList.toggle('dark', mode === 'dark');
};

export const setTheme = (mode) => {
  try {
    localStorage.setItem(KEY, mode);
  } catch { /* private mode: ignore */ }
  applyTheme(mode);
};

export const initTheme = () => applyTheme(getTheme());
