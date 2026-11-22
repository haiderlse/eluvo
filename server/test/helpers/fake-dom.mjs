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
  constructor(tag) { this.tagName = tag; this.attrs = new Map(); this.childNodes = []; this.listeners = {}; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  appendChild(node) { this.childNodes.push(node); return node; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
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
  return { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text) };
}
export function toHtml(node) {
  if (Array.isArray(node)) return node.map(toHtml).join('');
  if (node instanceof Text) return esc(node.text);
  const attrs = [...node.attrs].map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');
  return VOID.has(node.tagName) ? `<${node.tagName}${attrs}>` : `<${node.tagName}${attrs}>${node.childNodes.map(toHtml).join('')}</${node.tagName}>`;
}
