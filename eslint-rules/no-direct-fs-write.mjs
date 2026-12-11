import { BANNED_FS_CALLS, fsWriteBanMessage } from '../scripts/fs-write-hosts.mjs';

const banned = new Set(BANNED_FS_CALLS);

function calleeName(callee) {
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && callee.computed === false && callee.property.type === 'Identifier') {
    return callee.property.name;
  }
  return null;
}

const rule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow direct fs write calls under electron-main/ outside electron-main/documents/.',
    },
    schema: [],
    messages: {
      banned: fsWriteBanMessage(),
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (name !== null && banned.has(name)) context.report({ node, messageId: 'banned' });
      },
    };
  },
};

export default rule;
