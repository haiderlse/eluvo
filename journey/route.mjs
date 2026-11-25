// The journey's addresses. The part of the page's address after # says where the person is:
//   #/            the map (or the welcome, for someone who has not started)
//   #/pp/3        step 3 of the area pp (steps are counted from 1 in the address, from 0 everywhere else)
//   #/pp          wherever they are in that area
//   #/pp/done     the area's finished screen
//   #/support     Ask for support (#/support/pp: opened from that area)
//   #/certificate the Foundations certificate, once all five foundations are done
//   #/rm/tracker  a tab of the Roadmap, which is one page and not a run of steps (#/rm: the kit, where they left it)
// parseRoute never trusts the address, and settle() turns any route into one this person may see.
import { areaOf, furthest, ready } from './engine.mjs';
import { allLit } from './areas.mjs';

const HOME = Object.freeze({ name: 'home' });
const AREA = /^[a-z]{2}$/;
const STEP = /^[1-9][0-9]{0,3}$/;
const TAB = /^[a-z]{3,8}$/;

export function parseRoute(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#/') || hash.length > 40) return { ...HOME };
  const parts = hash.slice(2).split('/');
  const [first, second] = parts;
  if (parts.length > 2 || first === '') return { ...HOME };
  if (first === 'certificate') return second === undefined ? { name: 'certificate' } : { ...HOME };
  if (first === 'support') return second === undefined || AREA.test(second) ? { name: 'support', area: second ?? null } : { ...HOME };
  if (!AREA.test(first)) return { ...HOME };
  if (second === undefined) return { name: 'step', area: first, step: null };
  if (second === 'done') return { name: 'done', area: first };
  if (STEP.test(second)) return { name: 'step', area: first, step: Number(second) - 1 };
  return TAB.test(second) ? { name: 'sheet', area: first, tab: second } : { ...HOME };
}

export function formatRoute(route) {
  if (route.name === 'support') return route.area ? '#/support/' + route.area : '#/support';
  if (route.name === 'certificate') return '#/certificate';
  if (route.name === 'sheet') return '#/' + route.area + '/' + route.tab;
  if (route.name === 'done') return '#/' + route.area + '/done';
  if (route.name === 'step') return '#/' + route.area + (route.step == null ? '' : '/' + (route.step + 1));
  return '#/';
}

export function settle(route, journey, defs) {
  const built = (id) => typeof id === 'string' && Object.hasOwn(defs, id);
  if (route.name === 'support') return { name: 'support', area: built(route.area) ? route.area : null };
  if (!ready(journey)) return { name: 'welcome' };
  if (route.name === 'certificate') return allLit(journey) ? { name: 'certificate' } : { ...HOME };
  if ((route.name !== 'step' && route.name !== 'done' && route.name !== 'sheet') || !built(route.area)) return { ...HOME };
  const def = defs[route.area], area = areaOf(journey, route.area);
  if (def.sheet) {
    // one page with tabs: any address without a tab (or with `kit`) opens the kit where they left it
    const tab = route.name === 'sheet' && route.tab !== 'kit' ? route.tab : def.opens(area.answers);
    return def.tabs.includes(tab) ? { name: 'sheet', area: route.area, tab } : { ...HOME };
  }
  if (route.name === 'sheet') return { ...HOME };
  if (route.name === 'done') return area.done ? { name: 'done', area: route.area } : { name: 'step', area: route.area, step: area.step };
  const step = route.step == null ? area.step : Math.min(route.step, furthest(def, area));
  return { name: 'step', area: route.area, step };
}
