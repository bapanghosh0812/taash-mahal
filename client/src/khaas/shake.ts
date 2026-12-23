/** iPhones ask the player before a page may feel movement; the question must come from a tap. */
export function onShakeAllowed(): void { const D = (window as any).DeviceMotionEvent; if (typeof D?.requestPermission === 'function') void D.requestPermission().catch(() => undefined); }
