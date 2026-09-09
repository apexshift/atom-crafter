// Host internal: finding a free TCP port and asking whether one is answering.
//
// Shared by the host's thumbnail temporary server and Dev server's canvas and
// preview spawns — none of them owns the other's notion of "is this server up
// yet", so the probe lives on its own rather than in either.

const net = require('net');

function findFreePort(start) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(findFreePort(start + 1)));
    server.once('listening', () => {
      server.close(() => resolve(start));
    });
    server.listen(start, '127.0.0.1');
  });
}

function portAnswers(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const sock = net.connect(port, host);
    sock.setTimeout(1500);
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('error', () => resolve(false));
  });
}

// Probes the URL's port on its hostname plus both loopback families —
// on macOS "localhost" may resolve to ::1 while the server listens on IPv4.
async function serverAlive(urlString) {
  const u = new URL(urlString);
  const port = Number(u.port || 80);
  for (const host of [u.hostname, '127.0.0.1', '::1']) {
    if (await portAnswers(port, host)) return true;
  }
  return false;
}

module.exports = { findFreePort, portAnswers, serverAlive };
