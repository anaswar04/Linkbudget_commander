// Canvas handles + HiDPI resize.
import { $ } from '../utils/dom.js';

export const constCanvas = $('constellationCanvas');
export const chanCanvas = $('channelCanvas');
export const constCtx = constCanvas.getContext('2d');
export const chanCtx = chanCanvas.getContext('2d');

export function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  [constCanvas, chanCanvas].forEach(c => {
    const rect = c.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      c.width = Math.round(rect.width * dpr);
      c.height = Math.round(rect.height * dpr);
      c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  });
}
