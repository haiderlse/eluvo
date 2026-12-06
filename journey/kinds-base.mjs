// What every kind of block shares (journey/kinds.mjs, journey/kinds-more.mjs).
import { el } from './dom.mjs';
import { NOT_SURE } from './text.mjs';
import { icon } from './icons.mjs';

export const asList = (value) => (Array.isArray(value) ? value : value == null || value === '' ? [] : [value]);
export const button = (doc, cls, label, onClick, attrs = {}) => el(doc, 'button', { class: cls, attrs: { type: 'button', ...attrs }, on: { click: onClick } }, label);
// Hand an answer to the page: with the block's `at` when it names one entry of a record or one place of a list.
export const send = (onAnswer, block, value) => (block.at === undefined ? onAnswer(block.key, value) : onAnswer(block.key, value, block.at));
// One of several to pick, as a button. With the block's icons (her choice → an icon's name) it is a tile: the drawing
// above her words. Their own choice has no drawing, and "I'm not sure" stays the quiet one it was.
export const hasIcons = (icons) => Boolean(icons) && typeof icons === 'object';
export function chipButton(doc, icons, label, onClick) {
  if (label === NOT_SURE) return button(doc, 'jr-chip jr-quiet', label, onClick);
  if (!hasIcons(icons)) return button(doc, 'jr-chip', label, onClick);
  const pic = Object.hasOwn(icons, label) ? icon(doc, icons[label]) : null;
  return button(doc, 'jr-chip jr-tile', pic ? [pic, el(doc, 'span', { text: label })] : label, onClick);
}
export const atLimit = (block) => 'Up to ' + block.max + '. Unpick one first.';

// What a tap on one of several makes of the answer. undefined: at the limit, so nothing changes.
export function toggled(block, label) {
  if (block.single) return block.value === label ? null : label;
  const now = asList(block.value);
  if (label === NOT_SURE) return now.includes(NOT_SURE) ? [] : [NOT_SURE];
  const rest = now.filter((v) => v !== NOT_SURE);
  if (rest.includes(label)) return rest.filter((v) => v !== label);
  return block.max && rest.length >= block.max ? undefined : [...rest, label];
}

let made = 0;
// An id for a box and its label: 'jr-' + key, and a number after it when the key has many boxes (one per entry).
export const fieldId = (block) => 'jr-' + block.key + (block.at === undefined ? '' : '-' + (made += 1));
