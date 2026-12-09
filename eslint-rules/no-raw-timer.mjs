import { BANNED_TIMER_CALLS, timerBanMessage } from '../scripts/timer-hosts.mjs';

const banned = new Set(BANNED_TIMER_CALLS);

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
      description: 'Disallow raw timer calls outside electron-renderer/framework/schedule.ts.',
    },
    schema: [],
    messages: {
      banned: timerBanMessage(),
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
