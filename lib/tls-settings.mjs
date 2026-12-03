import { connect, checkServerIdentity } from 'node:tls';
import { isIP } from 'node:net';

export function negotiateVersion(host, address, version, timeout, { connectTls = connect } = {}) {
  // This context is exclusively a legacy-protocol probe, never an HTTP client.
  if (!['TLSv1', 'TLSv1.1'].includes(version)) return Promise.resolve('unchecked');
  const name = host.replace(/^\[|\]$/g, '');
  return new Promise((resolve) => {
    let timer, socket, finished = false;
    const finish = (status) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket?.destroy();
      resolve(status);
    };
    try {
      socket = connectTls({
        host: address,
        port: 443,
        servername: isIP(name) ? undefined : name,
        minVersion: version,
        maxVersion: version,
        // OpenSSL's default security level disables these protocols locally.
        // Enable them only here so a remote refusal can actually be observed.
        ciphers: 'DEFAULT@SECLEVEL=0',
        rejectUnauthorized: true,
        checkServerIdentity: (_host, cert) => checkServerIdentity(name, cert),
      }, () => finish(socket.getProtocol() === version ? 'accepted' : 'unchecked'));
      socket.once('error', (error) => finish(error.code === 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION' ? 'rejected' : 'unchecked'));
      socket.once('close', () => finish('unchecked'));
      timer = setTimeout(() => finish('unchecked'), timeout);
      if (finished) clearTimeout(timer);
    } catch {
      finish('unchecked');
    }
  });
}
