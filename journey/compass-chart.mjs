// Her Career Compass as a picture (journey/compass.mjs): six wedges from the centre (0) to the edge (10), in her six
// colours (journey.css .jr-cc-c-0 to 5, from app.css), one image whose label says every score. The `wheel` block.
import { svg } from './dom.mjs';
import { COMPASS } from './compass.mjs';

// Her chart: six wedges from the centre (0) to the edge (10), one image with the scores said in its label.
export function compassChart(doc, scores) {
  const N = COMPASS.length, cx = 200, cy = 185, R = 110, step = 2 * Math.PI / N, start = -Math.PI / 2;
  const pt = (r, a) => (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1);
  const rings = [1, 2, 3, 4, 5].map((k) => svg(doc, 'circle', { cx, cy, r: R * k / 5, class: 'jr-cc-ring' }));
  const spokes = COMPASS.map((_, i) => { const a = start + i * step; return svg(doc, 'line', { x1: cx, y1: cy, x2: (cx + R * Math.cos(a)).toFixed(1), y2: (cy + R * Math.sin(a)).toFixed(1), class: 'jr-cc-ring' }); });
  const wedges = scores.map((v, i) => {
    const a0 = start + i * step, a1 = a0 + step, r = R * (v || 0) / 10;
    return svg(doc, 'path', { class: 'jr-cc-wedge jr-cc-c-' + i + ' jr-cc-w-' + i, d: 'M' + cx + ' ' + cy + 'L' + pt(r, a0) + 'A' + r.toFixed(1) + ' ' + r.toFixed(1) + ' 0 0 1 ' + pt(r, a1) + 'Z' });
  });
  const labels = scores.map((v, i) => {
    const am = start + i * step + step / 2, lx = (cx + (R + 14) * Math.cos(am)).toFixed(1), ly = cy + (R + 14) * Math.sin(am);
    const nm = COMPASS[i].id === 'st' ? ['Strengths', 'and skills'] : [COMPASS[i].full];
    const anchor = Math.cos(am) > 0.2 ? 'start' : Math.cos(am) < -0.2 ? 'end' : 'middle';
    return svg(doc, 'text', { x: lx, y: (ly - 3 - (nm.length - 1) * 7).toFixed(1), 'text-anchor': anchor, class: 'jr-cc-label' },
      nm.map((t, j) => svg(doc, 'tspan', { x: lx, ...(j ? { dy: 14 } : {}), class: 'jr-cc-name' }, t)),
      svg(doc, 'tspan', { x: lx, dy: 14, class: 'jr-cc-v' }, String(v == null ? '' : v)));
  });
  return svg(doc, 'svg', { viewBox: '0 0 400 370', class: 'jr-cc-chart', role: 'img', 'aria-label': 'Your Career Compass. ' + scores.map((v, i) => COMPASS[i].full + ' ' + v).join(', ') },
    rings, spokes, wedges, labels);
}
