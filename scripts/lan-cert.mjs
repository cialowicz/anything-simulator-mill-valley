// HTTPS for the home network: a local certificate authority, made once, and a server
// certificate it signs for the Mac's Bonjour name and addresses. Devices trust the authority
// once; a new server certificate (for a new address, or near expiry) needs nothing more.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, networkInterfaces } from 'node:os';
import { join } from 'node:path';

const caDays = 3650;
/** Apple refuses server certificates valid for longer than 398 days. */
const serverDays = 397;
/** Make a new server certificate when the old one has less than this left. */
const renewSeconds = 30 * 86400;

/** External IPv4 addresses, from `os.networkInterfaces()`. */
export function lanAddresses(interfaces = networkInterfaces()) {
  return Object.values(interfaces)
    .flatMap((list) => list ?? [])
    .filter((i) => (i.family === 'IPv4' || i.family === 4) && !i.internal)
    .map((i) => i.address);
}

/** The Mac's Bonjour name, like `mcmac.local`; elsewhere, the host name. */
export function bonjourName() {
  if (process.platform === 'darwin') {
    try {
      return execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8' }).trim() + '.local';
    } catch {
      // Fall through to the host name.
    }
  }
  const name = hostname();
  return name.includes('.') ? name : name + '.local';
}

/** Subject alternative names for the server certificate, sorted and without repeats. */
export function altNames({ host, addresses }) {
  const names = new Set(['DNS:localhost', 'DNS:' + host, 'IP:127.0.0.1', ...addresses.map((a) => 'IP:' + a)]);
  return [...names].sort();
}

const openssl = (args, cwd) => execFileSync('openssl', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });

function stillValid(cert) {
  try {
    openssl(['x509', '-in', cert, '-noout', '-checkend', String(renewSeconds)]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Makes (or reuses) the authority and a server certificate for `names` in `dir`.
 * Returns the paths of the authority's certificate and the server's certificate and key.
 */
export function ensureCert(dir, names) {
  mkdirSync(dir, { recursive: true });
  const files = { ca: join(dir, 'ca.crt'), caKey: join(dir, 'ca.key'), cert: join(dir, 'server.crt'), key: join(dir, 'server.key') };
  const namesFile = join(dir, 'server.names');

  if (!existsSync(files.ca) || !existsSync(files.caKey) || !stillValid(files.ca)) {
    writeFileSync(
      join(dir, 'ca.cnf'),
      [
        '[req]',
        'distinguished_name = dn',
        'prompt = no',
        'x509_extensions = v3_ca',
        '[dn]',
        'CN = Anything Simulator LAN CA',
        '[v3_ca]',
        'basicConstraints = critical, CA:TRUE, pathlen:0',
        'keyUsage = critical, keyCertSign, cRLSign',
        'subjectKeyIdentifier = hash',
        '',
      ].join('\n'),
    );
    openssl(['req', '-x509', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', String(caDays), '-config', 'ca.cnf', '-keyout', 'ca.key', '-out', 'ca.crt'], dir);
    // A new authority invalidates the old server certificate.
    rmSync(files.cert, { force: true });
  }

  const wanted = names.join(',');
  const current = existsSync(namesFile) ? readFileSync(namesFile, 'utf8') : '';
  if (existsSync(files.cert) && existsSync(files.key) && current === wanted && stillValid(files.cert)) return files;

  const host = names.find((n) => n.startsWith('DNS:') && n !== 'DNS:localhost')?.slice(4) ?? 'localhost';
  writeFileSync(
    join(dir, 'server.ext'),
    [
      'basicConstraints = critical, CA:FALSE',
      'keyUsage = critical, digitalSignature, keyEncipherment',
      'extendedKeyUsage = serverAuth',
      'subjectAltName = ' + wanted,
      'authorityKeyIdentifier = keyid',
      '',
    ].join('\n'),
  );
  openssl(['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=' + host, '-keyout', 'server.key', '-out', 'server.csr'], dir);
  openssl(
    ['x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-set_serial', '0x' + randomBytes(16).toString('hex').replace(/^[89a-f]/, '1'), '-days', String(serverDays), '-sha256', '-extfile', 'server.ext', '-out', 'server.crt'],
    dir,
  );
  rmSync(join(dir, 'server.csr'), { force: true });
  writeFileSync(namesFile, wanted);
  return files;
}
