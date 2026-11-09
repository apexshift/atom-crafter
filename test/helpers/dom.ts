// Querying rendered DOM in a test: name the element type you expect and get it
// narrowed. A missing or wrong element fails the test with what was there.

export function queryAs<T extends Element>(
  root: ParentNode,
  selector: string,
  type: abstract new (...args: never[]) => T,
): T {
  const el = root.querySelector(selector);
  if (el instanceof type) return el;
  throw new Error(`expected a ${type.name} at "${selector}", got ${el ? el.constructor.name : 'nothing'}`);
}
