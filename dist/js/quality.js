// Device profile. Phones and tablets (coarse pointer) start at a lower render resolution and let the
// adaptive resolution (World.adapt) climb from there; the scene itself is the same on every device.
// Add ?quality=low or ?quality=high to the address to force either profile. Outside a browser (the
// tests) it is high.
const forced = globalThis.location ? new URLSearchParams(globalThis.location.search).get('quality') : null;
const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
export const lowPower = forced === 'low' || (forced !== 'high' && coarse);
