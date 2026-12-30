/**
 * happy-dom has no canvas. The pixel art module draws sprites into canvases when it loads, so give it a
 * 2D context that accepts every call and draws nothing. Tests that import game screens need this.
 */
const noop2d = new Proxy(
  {},
  {
    get: (_t, key) =>
      key === 'canvas'
        ? document.createElement('canvas')
        : key === 'getImageData' || key === 'createImageData'
          ? () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 })
          : key === 'measureText'
            ? () => ({ width: 0 })
            : key === 'createRadialGradient' || key === 'createLinearGradient'
              ? () => ({ addColorStop() {} })
              : () => undefined,
    set: () => true,
  },
);
HTMLCanvasElement.prototype.getContext = (() => noop2d) as unknown as HTMLCanvasElement['getContext'];
