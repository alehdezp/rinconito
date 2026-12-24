// Certificado autofirmado para servir HTTPS en la red local.
// Los móviles solo dan acceso al giroscopio en páginas HTTPS ("secure context"),
// así que lo generamos una vez y lo reutilizamos mientras cubra la IP actual.
import fs from 'node:fs';
import path from 'node:path';
import { generate } from 'selfsigned';

export async function loadOrCreateCert(dir, ips) {
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  const metaFile = path.join(dir, 'meta.json');

  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    const stillValid = Date.parse(meta.notAfter) - Date.now() > 7 * 24 * 3600 * 1000;
    const coversIps = ips.every((ip) => meta.ips.includes(ip));
    if (stillValid && coversIps) {
      return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
    }
  } catch {
    // No hay certificado todavía (o está roto): lo generamos abajo.
  }

  const notBeforeDate = new Date();
  const notAfterDate = new Date(notBeforeDate.getTime() + 365 * 24 * 3600 * 1000);
  const allIps = [...new Set(['127.0.0.1', ...ips])];
  const pems = await generate([{ name: 'commonName', value: 'rinconito.local' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notBeforeDate,
    notAfterDate,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [{ type: 2, value: 'localhost' }, ...allIps.map((ip) => ({ type: 7, ip }))],
      },
    ],
  });

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyFile, pems.private, { mode: 0o600 });
  fs.writeFileSync(certFile, pems.cert);
  fs.writeFileSync(metaFile, JSON.stringify({ ips: allIps, notAfter: notAfterDate.toISOString() }, null, 2));
  return { key: pems.private, cert: pems.cert };
}
