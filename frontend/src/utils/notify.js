// เสียงแจ้งเตือนสั้นๆ ด้วย Web Audio (ไม่ต้องใช้ไฟล์เสียง) และจำการตั้งค่าไว้ในเบราว์เซอร์
const KEY = 'ithd-sound';

export const isSoundOn = () => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};

export const setSoundOn = (on) => {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch { /* ignore */ }
};

let ctx = null;
export const playChime = () => {
  if (!isSoundOn()) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.4);
    });
  } catch { /* เบราว์เซอร์บางตัวไม่อนุญาตเสียงก่อนผู้ใช้โต้ตอบ */ }
};
