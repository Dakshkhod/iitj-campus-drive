// Graphics profile. Phones and tablets (coarse pointer) get the low-power profile: shorter draw distance,
// fewer characters, cheaper shadows and a lower starting resolution. Add ?quality=low or ?quality=high
// to the address to force either profile on any device. Outside a browser (the tests) it stays high.
const forced = globalThis.location ? new URLSearchParams(globalThis.location.search).get('quality') : null;
const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
export const lowPower = forced === 'low' || (forced !== 'high' && coarse);
