import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';

/*
 * Creates a throwaway HTTPS certificate for the LAN server. Browsers only hand the microphone to pages
 * served over HTTPS, so voice chat on Wi-Fi needs one. It lives in memory and is never written to disk.
 */
const der = (tag, ...parts) => {
  const body = Buffer.concat(parts.map(part => Buffer.from(part)));
  const size = [];
  for (let n = body.length; n > 0; n >>= 8) size.unshift(n & 255);
  const length = body.length < 128 ? [body.length] : [0x80 | size.length, ...size];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
};
const sequence = (...parts) => der(0x30, ...parts);
const oid = hex => der(0x06, Buffer.from(hex, 'hex'));
const utcTime = date => der(0x17, date.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z');

export function selfSignedCertificate(ips = []) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const ecdsaSha256 = sequence(oid('2a8648ce3d040302'));
  const name = sequence(der(0x31, sequence(oid('550403'), der(0x0c, 'IITJ Campus Drive LAN'))));
  const day = 86_400_000, now = Date.now();
  const serial = randomBytes(12);
  serial[0] = serial[0] & 0x7f | 0x40;
  const altNames = sequence(
    der(0x82, 'localhost'),
    ...['127.0.0.1', ...ips].map(ip => der(0x87, ip.split('.').map(Number)))
  );
  const extensions = der(0xa3, sequence(
    sequence(oid('551d11'), der(0x04, altNames)),
    sequence(oid('551d25'), der(0x04, sequence(oid('2b06010505070301'))))
  ));
  const body = sequence(
    der(0xa0, der(0x02, [2])), der(0x02, serial), ecdsaSha256, name,
    sequence(utcTime(new Date(now - day)), utcTime(new Date(now + 90 * day))), name,
    publicKey.export({ type: 'spki', format: 'der' }), extensions
  );
  const certificate = sequence(body, ecdsaSha256, der(0x03, [0], sign('sha256', body, privateKey)));
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: '-----BEGIN CERTIFICATE-----\n' + certificate.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----\n'
  };
}
