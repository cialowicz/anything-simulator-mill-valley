import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script without types.
import { altNames, ensureCert, lanAddresses } from '../../scripts/lan-cert.mjs';

const hasOpenssl = (() => {
  try {
    execFileSync('openssl', ['version']);
    return true;
  } catch {
    return false;
  }
})();

describe('LAN certificate names', () => {
  it('names the Bonjour host, localhost and every address, once each, in order', () => {
    expect(altNames({ host: 'mcmac.local', addresses: ['192.168.0.7', '10.0.0.2', '192.168.0.7'] })).toEqual([
      'DNS:localhost',
      'DNS:mcmac.local',
      'IP:10.0.0.2',
      'IP:127.0.0.1',
      'IP:192.168.0.7',
    ]);
  });

  it('takes external IPv4 addresses only', () => {
    const interfaces = {
      lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
      en0: [
        { address: 'fe80::1', family: 'IPv6', internal: false },
        { address: '192.168.0.7', family: 'IPv4', internal: false },
      ],
      bridge0: undefined,
    };
    expect(lanAddresses(interfaces)).toEqual(['192.168.0.7']);
  });
});

describe.skipIf(!hasOpenssl)('LAN certificates from openssl', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lan-cert-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const openssl = (...args: string[]) => execFileSync('openssl', args, { encoding: 'utf8' });
  const read = (name: string) => readFileSync(join(dir, name), 'utf8');

  it('makes an authority and a server certificate it signs, for server authentication only', () => {
    const files = ensureCert(dir, ['DNS:localhost', 'DNS:test.local', 'IP:127.0.0.1', 'IP:192.168.0.7']);
    expect(files.ca).toBe(join(dir, 'ca.crt'));
    expect(openssl('verify', '-CAfile', files.ca, files.cert)).toContain(': OK');
    const text = openssl('x509', '-in', files.cert, '-noout', '-text');
    expect(text).toContain('DNS:test.local');
    expect(text).toContain('IP Address:192.168.0.7');
    expect(text).toContain('TLS Web Server Authentication');
    expect(text).not.toContain('CA:TRUE');
    // Valid for at most 397 days, within Apple's limit for server certificates.
    expect(() => openssl('x509', '-in', files.cert, '-noout', '-checkend', String(398 * 86400))).toThrow();
    expect(openssl('x509', '-in', files.ca, '-noout', '-text')).toContain('CA:TRUE');
  });

  it('reuses both while the names stay the same', () => {
    const before = [read('ca.crt'), read('server.crt'), read('server.key')];
    ensureCert(dir, ['DNS:localhost', 'DNS:test.local', 'IP:127.0.0.1', 'IP:192.168.0.7']);
    expect([read('ca.crt'), read('server.crt'), read('server.key')]).toEqual(before);
  });

  it('makes a new server certificate, from the same authority, when an address changes', () => {
    const ca = read('ca.crt'),
      cert = read('server.crt');
    const files = ensureCert(dir, ['DNS:localhost', 'DNS:test.local', 'IP:127.0.0.1', 'IP:192.168.0.9']);
    expect(read('ca.crt')).toBe(ca);
    expect(read('server.crt')).not.toBe(cert);
    expect(openssl('x509', '-in', files.cert, '-noout', '-text')).toContain('IP Address:192.168.0.9');
    expect(openssl('verify', '-CAfile', files.ca, files.cert)).toContain(': OK');
  });
});
