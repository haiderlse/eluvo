// A very small stand-in for the browser's document, for testing what the account scripts build with DOM methods.
// Elements keep their attributes in the order they were set; toHtml() writes them out with everything escaped, the way
// a browser would serialise them, so a test can read what was built as markup.
const esc = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const VOID = new Set(['input', 'br', 'img', 'hr']);

class Text {
  constructor(text) { this.text = String(text); }
  get textContent() { return this.text; }
}
class Element {
  constructor(tag) { this.tagName = tag; this.attrs = new Map(); this.childNodes = []; this.listeners = {}; this.captures = {}; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  appendChild(node) { this.childNodes.push(node); return node; }
  // Added 2026-11-25 for the journey's screens: what they use beyond the account pages.
  append(...nodes) { for (const n of nodes) this.childNodes.push(typeof n === 'string' ? new Text(n) : n); }
  replaceChildren(...nodes) { this.childNodes = []; this.append(...nodes); }
  insertBefore(node, before) { const i = before ? this.childNodes.indexOf(before) : -1; if (i < 0) this.childNodes.push(node); else this.childNodes.splice(i, 0, node); return node; }
  removeChild(node) { this.childNodes = this.childNodes.filter((n) => n !== node); return node; }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(on) { if (on) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
  // Added 2026-11-27 (plan 4's final review): a listener can capture, as a screen's guard against a double tap does.
  addEventListener(type, fn, options) {
    const capture = options === true || Boolean(options && options.capture);
    ((capture ? this.captures : this.listeners)[type] ??= []).push(fn);
  }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(text) { this.childNodes = text === '' ? [] : [new Text(text)]; }
  get id() { return this.getAttribute('id') ?? ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') ?? ''; }
  set className(v) { this.setAttribute('class', v); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(on) { if (on) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
}

export function fakeDocument() {
  const doc = { activeElement: null, createTextNode: (text) => new Text(text) };
  const make = (tag, ns) => { const e = new Element(tag); e.ownerDocument = doc; e.value = ''; if (ns) e.namespaceURI = ns; return e; };
  doc.createElement = (tag) => make(tag);
  doc.createElementNS = (ns, tag) => make(tag, ns);
  return doc;
}
// Every element under a node (the node included) that passes the test, in document order.
export function all(node, pass = () => true) {
  if (!(node instanceof Element)) return [];
  return [...(pass(node) ? [node] : []), ...node.childNodes.flatMap((n) => all(n, pass))];
}
export const byClass = (node, name) => all(node, (e) => e.className.split(' ').includes(name));
export const byTag = (node, tag) => all(node, (e) => e.tagName === tag);
// Run an element's listeners for an event, as the browser would on a click or a key.
export function fire(element, type, event = {}) {
  const ev = { type, target: element, preventDefault() { ev.defaultPrevented = true; }, stopPropagation() {}, ...event };
  for (const fn of element.listeners[type] ?? []) fn(ev);
  return ev;
}
// A tap as the browser delivers it, from root down to the element: the capturing listeners on the way down (any of them
// can stop it there, or prevent what it would do, as a link's going), then the element's own, then the rest back up.
export function tapIn(root, element, type = 'click', event = {}) {
  const path = (function find(node) {
    if (node === element) return [node];
    if (!(node instanceof Element)) return null;
    for (const child of node.childNodes) { const p = find(child); if (p) return [node, ...p]; }
    return null;
  })(root);
  if (!path) throw new Error('tapIn: the element is not under the root');
  let stopped = false;
  const ev = { type, target: element, preventDefault() { ev.defaultPrevented = true; }, stopPropagation() { stopped = true; }, ...event };
  for (const node of path.slice(0, -1)) { for (const fn of node.captures[type] ?? []) fn(ev); if (stopped) return ev; }
  for (const fn of [...(element.captures[type] ?? []), ...(element.listeners[type] ?? [])]) fn(ev);
  for (const node of path.slice(0, -1).reverse()) { if (stopped) return ev; for (const fn of node.listeners[type] ?? []) fn(ev); }
  return ev;
}
export function toHtml(node) {
  if (Array.isArray(node)) return node.map(toHtml).join('');
  if (node instanceof Text) return esc(node.text);
  const attrs = [...node.attrs].map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');
  return VOID.has(node.tagName) ? `<${node.tagName}${attrs}>` : `<${node.tagName}${attrs}>${node.childNodes.map(toHtml).join('')}</${node.tagName}>`;
}
