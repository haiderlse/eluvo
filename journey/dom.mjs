// Building the page with DOM methods only: nothing here ever parses markup, so a person's own words can never become
// anything but text. No inline styles and no inline handlers either: looks live in journey.css, behaviour in `on`.
const SVG_NS = 'http://www.w3.org/2000/svg';

function add(doc, parent, kid) {
  if (kid == null || kid === false) return;
  if (Array.isArray(kid)) { for (const k of kid) add(doc, parent, k); return; }
  parent.appendChild(typeof kid === 'object' ? kid : doc.createTextNode(String(kid)));
}

function setAttrs(node, attrs) {
  for (const [name, value] of Object.entries(attrs || {})) {
    if (name === 'style' || name.startsWith('on')) throw new Error('journey: no ' + name + ' attribute; use journey.css or `on`');
    if (value == null || value === false) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
}

// el(doc, 'button', { class, text, attrs: {...}, on: { click } }, ...children)
export function el(doc, tag, props, ...kids) {
  const node = doc.createElement(tag), p = props || {};
  if (p.class) node.className = p.class;
  setAttrs(node, p.attrs);
  for (const [type, fn] of Object.entries(p.on || {})) node.addEventListener(type, fn);
  if (p.text != null) node.textContent = String(p.text);
  add(doc, node, kids);
  return node;
}

export function svg(doc, tag, attrs, ...kids) {
  const node = doc.createElementNS(SVG_NS, tag);
  setAttrs(node, attrs);
  add(doc, node, kids);
  return node;
}

// Empty a node and put these children in.
export function fill(doc, node, ...kids) {
  node.replaceChildren();
  add(doc, node, kids);
  return node;
}

// The first element with this tag under a node (the node included), or null. Works on the test's stand-in document too.
export function firstTag(node, tag) {
  if (!node || typeof node.tagName !== 'string') return null;
  if (node.tagName.toLowerCase() === tag) return node;
  for (const kid of Array.from(node.childNodes || [])) {
    const found = firstTag(kid, tag);
    if (found) return found;
  }
  return null;
}

// Is this element the node, or somewhere under it?
export function holds(node, target) {
  if (!node || !target) return false;
  if (node === target) return true;
  return Array.from(node.childNodes || []).some((kid) => holds(kid, target));
}

// The first element under a node (the node included) that a person can press or type in, or null.
export function firstControl(node) {
  for (const tag of ['button', 'input', 'textarea', 'select']) {
    const found = firstTag(node, tag);
    if (found) return found;
  }
  return null;
}
