// Host internal: containment for renderer-supplied file paths.
//
// Capabilities require this rather than reimplementing the open-project
// check the asset protocol and style panel already used. Not a Host bag
// field — the caller passes the root it got from `projectRoot()`.

const path = require('path');

function assertInProject(filePath, root) {
  const abs = path.resolve(String(filePath || ''));
  if (!root || !(abs + path.sep).startsWith(root + path.sep)) {
    throw new Error('Refusing to touch a file outside the open project.');
  }
  return abs;
}

module.exports = { assertInProject };
