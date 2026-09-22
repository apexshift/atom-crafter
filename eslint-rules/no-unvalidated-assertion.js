// Flags `x as Foo` / `<Foo>x` type assertions written outside a function that
// has just validated `x` — see the "bare type assertion" bullet of #291. This
// is deliberately a heuristic, not a soundness proof: it recognises the
// narrowing shapes this codebase actually uses (typeof/instanceof/
// Array.isArray/custom `isFoo()` guards, nullish checks, and their early-return
// form) and lets a cast through when one of those covers the same base
// expression in scope. Anything cleverer than that should reach for a real
// type instead of asking this rule to understand it.
'use strict';

const GUARD_CALL_NAME = /^is[A-Z]|Guard$/;

function getBaseText(sourceCode, node) {
  return sourceCode.getText(node).trim();
}

/**
 * Flattens a (possibly compound, AND-only) guard expression into the base
 * expressions it narrows, each tagged with whether reaching this branch
 * required the guard to be truthy (`positive`) or falsy.
 *
 * OR-compound guards are skipped (returns []): De Morgan's makes a safe
 * per-clause narrowing claim unsound without more bookkeeping than this
 * heuristic is worth.
 */
function collectGuards(sourceCode, node, positive, out = []) {
  if (!node) return out;

  if (node.type === 'UnaryExpression' && node.operator === '!') {
    return collectGuards(sourceCode, node.argument, !positive, out);
  }

  if (node.type === 'LogicalExpression' && node.operator === '&&') {
    collectGuards(sourceCode, node.left, positive, out);
    collectGuards(sourceCode, node.right, positive, out);
    return out;
  }

  if (node.type === 'CallExpression') {
    const callee = node.callee;
    const name =
      callee.type === 'Identifier'
        ? callee.name
        : callee.type === 'MemberExpression' && callee.property.type === 'Identifier'
          ? callee.property.name
          : null;
    if (name === 'isArray' && callee.type === 'MemberExpression') {
      // Array.isArray(x)
      if (node.arguments[0]) out.push({ base: getBaseText(sourceCode, node.arguments[0]), positive });
      return out;
    }
    if (name && GUARD_CALL_NAME.test(name) && node.arguments[0]) {
      out.push({ base: getBaseText(sourceCode, node.arguments[0]), positive });
    }
    return out;
  }

  if (node.type === 'BinaryExpression') {
    const { operator, left, right } = node;

    if (operator === 'instanceof') {
      out.push({ base: getBaseText(sourceCode, left), positive });
      return out;
    }

    if (operator === 'in') {
      out.push({ base: getBaseText(sourceCode, right), positive });
      return out;
    }

    const eq = ['==', '==='];
    const neq = ['!=', '!=='];
    if (eq.includes(operator) || neq.includes(operator)) {
      const branchPositive = eq.includes(operator) ? positive : !positive;

      // typeof x === 'string'
      const typeofSide = left.type === 'UnaryExpression' && left.operator === 'typeof' ? left : right;
      const literalSide = typeofSide === left ? right : left;
      if (typeofSide.type === 'UnaryExpression' && typeofSide.operator === 'typeof' && literalSide.type === 'Literal') {
        out.push({ base: getBaseText(sourceCode, typeofSide.argument), positive: branchPositive });
        return out;
      }

      // x != null / x !== undefined
      const nullSide =
        (left.type === 'Literal' && left.value === null) || (left.type === 'Identifier' && left.name === 'undefined')
          ? left
          : (right.type === 'Literal' && right.value === null) || (right.type === 'Identifier' && right.name === 'undefined')
            ? right
            : null;
      if (nullSide) {
        const valueSide = nullSide === left ? right : left;
        out.push({ base: getBaseText(sourceCode, valueSide), positive: !branchPositive });
        return out;
      }
    }
  }

  return out;
}

function branchIsValidatedBy(guards, baseText) {
  return guards.some((g) => g.base === baseText && g.positive);
}

function blockExitsUnconditionally(block) {
  const statements = block.type === 'BlockStatement' ? block.body : [block];
  const last = statements[statements.length - 1];
  return !!last && ['ReturnStatement', 'ThrowStatement', 'ContinueStatement', 'BreakStatement'].includes(last.type);
}

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow a bare type assertion on a value that has not just been validated in scope.',
    },
    schema: [],
    messages: {
      unvalidated:
        "Unvalidated type assertion on '{{base}}'. Narrow it with a typeof/instanceof/Array.isArray/custom guard first, or use a real type instead of `as`.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();

    function check(node, expression) {
      const baseText = getBaseText(sourceCode, expression);

      let child = node;
      let ancestor = node.parent;
      while (ancestor && !/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|Program)$/.test(ancestor.type)) {
        if (ancestor.type === 'IfStatement') {
          const positive = child === ancestor.consequent;
          const negative = child === ancestor.alternate;
          if (positive && branchIsValidatedBy(collectGuards(sourceCode, ancestor.test, true), baseText)) return;
          if (negative && branchIsValidatedBy(collectGuards(sourceCode, ancestor.test, false), baseText)) return;
        } else if (ancestor.type === 'ConditionalExpression') {
          const positive = child === ancestor.consequent;
          const negative = child === ancestor.alternate;
          if (positive && branchIsValidatedBy(collectGuards(sourceCode, ancestor.test, true), baseText)) return;
          if (negative && branchIsValidatedBy(collectGuards(sourceCode, ancestor.test, false), baseText)) return;
        } else if (ancestor.type === 'LogicalExpression' && child === ancestor.right) {
          const positive = ancestor.operator === '&&';
          if (branchIsValidatedBy(collectGuards(sourceCode, ancestor.left, positive), baseText)) return;
        } else if (ancestor.type === 'BlockStatement' || ancestor.type === 'Program') {
          const statements = ancestor.body;
          const index = statements.indexOf(child);
          if (index > 0) {
            for (let i = 0; i < index; i++) {
              const stmt = statements[i];
              if (stmt.type !== 'IfStatement' || stmt.alternate) continue;
              if (!blockExitsUnconditionally(stmt.consequent)) continue;
              // `if (guard) return/throw/...;` with no else — everything
              // after it only runs when the guard's negation held.
              const guards = collectGuards(sourceCode, stmt.test, false);
              if (branchIsValidatedBy(guards, baseText)) return;
            }
          }
        }

        child = ancestor;
        ancestor = ancestor.parent;
      }

      context.report({ node, messageId: 'unvalidated', data: { base: baseText } });
    }

    return {
      TSAsExpression(node) {
        if (node.typeAnnotation.type === 'TSTypeReference' && node.typeAnnotation.typeName.type === 'Identifier' && node.typeAnnotation.typeName.name === 'const') {
          return;
        }
        check(node, node.expression);
      },
      TSTypeAssertion(node) {
        check(node, node.expression);
      },
    };
  },
};
