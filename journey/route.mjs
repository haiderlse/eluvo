// The journey's addresses. The part of the page's address after # says where the person is:
//   #/            the map (or the welcome, for someone who has not started)
//   #/pp/3        step 3 of the area pp (steps are counted from 1 in the address, from 0 everywhere else)
//   #/pp/3/2      the second screen of step 3, in an area shown as a session (screens counted from 1, the first unwritten)
//   #/pp          wherever they are in that area
//   #/pp/done     the area's finished screen
//   #/support     Ask for support (#/support/pp: opened from that area)
//   #/certificate the Foundations certificate, once all five foundations are done
//   #/cc          her welcome and Career Compass, a session (after the name and age; again from the map)
//   #/rm/tracker  a screen of the Roadmap, which is one page and not a run of steps (#/rm: its home; #/rm/kit: the kit, where they left it)
// parseRoute never trusts the address, and settle() turns any route into one this person may see.
import { areaOf, furthest, ready, contextOf, screensOf, screenAt } from './engine.mjs';
import { allLit } from './areas.mjs';

const HOME = Object.freeze({ name: 'home' });
const AREA = /^[a-z]{2}$/;
const KIM = Object.freeze(['pp', 'sx']);   // the areas with a step a call with Kim can be started from (journey/screens/kim.mjs)
const STEP = /^[1-9][0-9]{0,3}$/;
const SCREEN = /^[1-9][0-9]?$/;
const TAB = /^[a-z]{3,8}$/;

export function parseRoute(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#/') || hash.length > 40) return { ...HOME };
  const parts = hash.slice(2).split('/');
  const [first, second, third] = parts;
  if (parts.length > 3 || first === '') return { ...HOME };
  if (parts.length === 3) {
    return AREA.test(first) && STEP.test(second) && SCREEN.test(third) ? { name: 'step', area: first, step: Number(second) - 1, screen: Number(third) - 1 } : { ...HOME };
  }
  if (first === 'certificate') return second === undefined ? { name: 'certificate' } : { ...HOME };
  if (first === 'today') return second === undefined ? { name: 'today' } : { ...HOME };
  if (first === 'me') return second === undefined ? { name: 'me' } : { ...HOME };   // the profile, "Know myself"
  if (first === 'kim') return parts.length === 2 && KIM.includes(second) ? { name: 'kim', area: second } : { ...HOME };
  if (first === 'support') return second === undefined || AREA.test(second) ? { name: 'support', area: second ?? null } : { ...HOME };
  if (!AREA.test(first)) return { ...HOME };
  if (second === undefined) return { name: 'step', area: first, step: null, screen: null };
  if (second === 'done') return { name: 'done', area: first };
  if (STEP.test(second)) return { name: 'step', area: first, step: Number(second) - 1, screen: null };
  return TAB.test(second) ? { name: 'sheet', area: first, tab: second } : { ...HOME };
}

export function formatRoute(route) {
  if (route.name === 'support') return route.area ? '#/support/' + route.area : '#/support';
  if (route.name === 'kim') return '#/kim/' + route.area;
  if (route.name === 'certificate') return '#/certificate';
  if (route.name === 'today') return '#/today';
  if (route.name === 'me') return '#/me';
  if (route.name === 'sheet') return '#/' + route.area + '/' + route.tab;
  if (route.name === 'done') return '#/' + route.area + '/done';
  if (route.name === 'step') {
    if (route.step == null) return '#/' + route.area;
    return '#/' + route.area + '/' + (route.step + 1) + (Number.isInteger(route.screen) && route.screen > 0 ? '/' + (route.screen + 1) : '');
  }
  return '#/';
}

const HERE = Symbol('where they are');
// A step's route. For an area shown as a session it names a screen: the one asked for (the first when none was, or
// theirs for HERE), never past the limit. The limit is their own screen on the step they are on, and the step's last
// shown screen on any step they have passed or in a finished area. A screen that does not show gives the one below it.
// HERE on their own step is their own screen, also when they are going through a finished area again.
function onStep(def, area, id, step, asked, journey, now) {
  if (!Array.isArray(def.sessions) || !def.sessions.length) return { name: 'step', area: id, step };
  const ctx = contextOf(journey, now), stepDef = def.steps[step];
  const shown = screensOf(stepDef, area.answers, ctx);
  const mine = step === area.step, own = mine && !area.done;
  const limit = own ? screenAt(stepDef, area, ctx) : shown[shown.length - 1];
  const wanted = asked === HERE ? (mine ? screenAt(stepDef, area, ctx) : shown[0]) : Number.isInteger(asked) ? asked : shown[0];
  const fits = shown.filter((n) => n <= Math.min(wanted, limit));
  return { name: 'step', area: id, step, screen: fits.length ? fits[fits.length - 1] : shown[0] };
}

export function settle(route, journey, defs, now = 0) {
  const built = (id) => typeof id === 'string' && Object.hasOwn(defs, id);
  if (route.name === 'support') return { name: 'support', area: built(route.area) ? route.area : null };
  if (!ready(journey)) return { name: 'welcome' };
  if (route.name === 'kim') return KIM.includes(route.area) && built(route.area) ? { name: 'kim', area: route.area } : { ...HOME };
  if (route.name === 'certificate') return allLit(journey) ? { name: 'certificate' } : { ...HOME };
  if (route.name === 'today') return { name: 'today' };
  if (route.name === 'me') return { name: 'me' };
  if ((route.name !== 'step' && route.name !== 'done' && route.name !== 'sheet') || !built(route.area)) return { ...HOME };
  const def = defs[route.area], area = areaOf(journey, route.area);
  if (def.sheet) {
    // one page of several screens: an address without one opens its home (the kit where they left it, for a page
    // with no home); `kit` opens the kit where they left it
    const left = () => def.opens(area.answers);
    const tab = route.name !== 'sheet' ? def.home || left() : route.tab === 'kit' ? left() : route.tab;
    return def.tabs.includes(tab) ? { name: 'sheet', area: route.area, tab } : { ...HOME };
  }
  if (route.name === 'sheet') return { ...HOME };
  if (route.name === 'done') return area.done ? { name: 'done', area: route.area } : onStep(def, area, route.area, area.step, HERE, journey, now);
  if (route.step == null) return onStep(def, area, route.area, area.step, HERE, journey, now);
  // an address past where they can go is pulled back to where they are (the phone's Forward after its Back)
  const top = furthest(def, area);
  return onStep(def, area, route.area, Math.min(route.step, top), route.step > top ? HERE : route.screen, journey, now);
}
