'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const names = ['Alder', 'Birch', 'Cedar', 'Dune', 'Elm', 'Flint', 'Grove', 'Heath',
  'Iris', 'Juniper', 'Kite', 'Linden', 'Maple', 'North', 'Oak', 'Pine',
  'Quartz', 'Ridge', 'Stone', 'Tide', 'Union', 'Vale', 'West', 'Yarrow'];
const sources = ['Parent', 'Segment', 'Year', 'Noise'];
const presets = [[8, 8, 2], [8, 1, 2], [3, 4, 10]];
const controls = ['#years', '#parent', '#noise'].map($);
const compact = matchMedia('(min-width: 1060px) and (max-height: 700px)');
const mean = a => a.reduce((sum, v) => sum + v, 0) / a.length;
const pct = v => v.toFixed(1).replace(/^-0\.0$/, '0.0').replace('-', '−') + '%';
const sid = i => 'S' + String(i + 1).padStart(2, '0');
const ids = Array.from({length: 96}, (_, i) => i);
const parents = names.map((_, i) => i);
const family = (p, order) => order.slice(4*p, 4*p + 4);
const owner = (i, order) => Math.floor(order.indexOf(i)/4);
let story, settings, selected, shuffled, revealed, guess, expanded, data, order, ranking, means;

function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function svg(root, tag, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  root.append(node);
  return node;
}

function row(table, cells, heading = false) {
  const tr = table.insertRow();
  cells.forEach((value, i) => {
    const cell = element(heading || !i ? 'th' : 'td', value);
    if (heading || !i) cell.scope = heading ? 'col' : 'row';
    tr.append(cell);
  });
  return tr;
}

function start(index) {
  story = index;
  settings = [...presets[index]];
  selected = 60;
  shuffled = revealed = expanded = false;
  guess = null;
  render();
}

function render() {
  data = panels.scenarios[settings.join('-')];
  order = shuffled ? panels.order : ids;
  means = data.trajectories.map(mean);
  const parentMean = p => mean(family(p, ids).map(i => means[i]));
  ranking = [...parents].sort((a, b) => parentMean(b) - parentMean(a));
  controls.forEach((el, i) => { el.value = String(settings[i]); });
  const custom = settings.join() !== presets[story].join();
  $('#edited').textContent = custom ? 'Edited' : 'Preset ' + (story + 1);
  $$('[data-story]').forEach((el, i) => el.setAttribute('aria-pressed', !custom && story === i));
  $('#sample').textContent = '24 parents · 96 segments · ' + settings[0] + ' years';
  $('#shuffle span').textContent = shuffled ? 'Restore parents' : 'Shuffle parents';
  $('#shuffle').classList.toggle('restore', shuffled);
  $('#original-key').hidden = !shuffled;
  drawPlot();
  detail();
  results();
  $('#live').textContent = $('#sample').textContent + '. ' +
    (shuffled ? 'Shuffled. Estimated parent share before and after. ' : 'Original groups. ') +
    (revealed ? $('#change').textContent + ' ' + $('#explain').textContent : 'Make a prediction.');
}

function drawPlot() {
  const plot = $('#plot');
  // Match the actual chart layout, including when zoom reduces the available width.
  const cols = getComputedStyle(plot).display === 'grid' ? 2 : 1;
  const subset = cols === 1 && !expanded;
  const active = owner(selected, order);
  // Keep a complete page of neighboring families around a previously hidden selection.
  const first = subset ? 6*Math.floor(ranking.indexOf(active)/6) : 0;
  const visible = ranking.slice(first, first + (subset ? 6 : 24));
  const hadFocus = plot.contains(document.activeElement);
  plot.setAttribute('aria-label', 'Mean segment margins, parents ' + (first+1) + ' through ' +
    (first+visible.length) + ' of 24, ranked by original parent mean');
  $('#order-note').textContent = shuffled
    ? 'Each parent still has four segments. Ticks mark the original parent averages.'
    : 'Four segments per parent, ranked by parent average. Select a dot to follow it below.';
  const w = Math.floor((plot.clientWidth - (cols - 1)*24)/cols);
  const h = cols === 1 ? 29 : compact.matches ? 25 : 30;
  const n = visible.length/cols;
  // Use all 96 means, even when the phone shows only six families.
  const lower = Math.min(-0.1, ...means);
  const upper = Math.max(20, ...means);
  const span = w - 96;
  const intervals = Math.ceil(upper/10) - Math.floor(lower/10);
  const step = span / intervals >= 36 ? 10 : 20;
  const min = Math.floor(lower/step)*step;
  const max = Math.ceil(upper/step)*step;
  const x = v => 74 + (v-min)/(max-min)*span;
  const y = r => 20 + (r+0.5)*h;
  plot.replaceChildren();
  for (let col = 0; col < cols; col++) {
    const chart = svg(plot, 'svg', {viewBox: '0 0 ' + w + ' ' + (n*h+24), width:w,
      role:'group', 'aria-label':'Parent groups ' + (col+1)});
    const rows = visible.slice(col*n, (col+1)*n);
    const r = rows.indexOf(active);
    if (r >= 0) svg(chart, 'rect', {x:0, y:y(r)-h/2, width:w, height:h, rx:3, class:'wash'});
    for (let tick = min; tick <= max; tick += step) {
      svg(chart, 'text', {x:x(tick), y:12, 'text-anchor':'middle', class:'tick'},
        String(tick).replace('-', '−') + '%');
      svg(chart, 'line', {x1:x(tick), x2:x(tick), y1:21, y2:20+n*h, class:tick ? 'grid' : 'zero'});
    }
    rows.forEach((p, j) => {
      const group = family(p, order);
      const xs = group.map(i => x(means[i]));
      svg(chart, 'text', {x:5, y:y(j)+4, class:p === active ? 'active-name' : 'name'}, names[p]);
      svg(chart, 'line', {x1:Math.min(...xs), x2:Math.max(...xs), y1:y(j), y2:y(j),
        class:p === active ? 'stem hot' : 'stem'});
      if (shuffled) {
        const original = mean(family(p, ids).map(i => means[i]));
        const mark = svg(chart, 'line', {x1:x(original), x2:x(original), y1:y(j)-9, y2:y(j)+9,
          class:'original'});
        svg(mark, 'title', {}, 'Original mean ' + pct(original));
      }
      const points = [...group].sort((a, b) => means[a]-means[b]);
      // Only stagger near-coincident dots vertically. Their x positions are exact.
      const offsets = new Map();
      let spacing = 8;
      for (const i of points) {
        const free = [0, -spacing, spacing].find(dy => [...offsets].every(([k, py]) =>
          Math.hypot(x(means[k])-x(means[i]), py-dy) >= spacing));
        if (free === undefined) {
          // Four nearly equal means need four distinct, clickable lanes.
          spacing = h / 4;
          points.forEach((id, lane) => offsets.set(id, (lane-1.5)*spacing));
          break;
        }
        offsets.set(i, free);
      }
      for (const i of points.sort((a,b) => Number(a===selected)-Number(b===selected))) {
        const label = names[p] + ' · ' + sid(i) + ' · ' + pct(means[i]);
        const dot = svg(chart, 'g', {role:'button', tabindex:i === selected ? 0 : -1,
          'aria-label':label, 'aria-pressed':i === selected, 'data-id':i,
          class:'dot' + (p === active ? ' related' : '') + (i === selected ? ' selected' : ''),
          transform:'translate(' + x(means[i]) + ' ' + (y(j)+offsets.get(i)) + ')'});
        svg(dot, 'title', {}, label);
        svg(dot, 'circle', {r:spacing-1, class:'target'});
        const radius = spacing === 8 ? 4.7 : spacing/2 - 0.4;
        svg(dot, 'circle', {r:i === selected ? radius+0.9 : radius, class:'point'});
        if (i === selected) svg(dot, 'circle', {r:2, class:'center'});
        dot.onclick = () => select(i);
        dot.onkeydown = event => {
          const shift = {ArrowLeft:-1, ArrowRight:1, ArrowDown:4, ArrowUp:-4,
            Enter:0, ' ':0}[event.key];
          if (shift === undefined) return;
          event.preventDefault();
          moveSegment(i, shift);
        };
      }
    });
  }
  if (hadFocus) {
    const dot = plot.querySelector('.selected');
    dot.focus({preventScroll:true});
    dot.scrollIntoView({block:'nearest', inline:'nearest', behavior:'instant'});
  }
  $('#expand').textContent = expanded ? 'Show fewer parents' : 'Show all 24 parents';
  $('#expand').setAttribute('aria-expanded', expanded);
}

// Keep the touch controls in the same order as keyboard navigation.
function moveSegment(i, shift) {
  const sequence = ranking.flatMap(k => family(k, order).sort((a,b) => means[a]-means[b]));
  select(sequence[(sequence.indexOf(i)+shift+sequence.length)%sequence.length]);
}
$('#prev-segment').onclick = () => moveSegment(selected, -1);
$('#next-segment').onclick = () => moveSegment(selected, 1);

function select(i) {
  selected = i;
  drawPlot();
  detail();
  $('#live').textContent = $('#segment').selectedOptions[0].textContent + '. ' + $('#level').textContent;
}

function detail() {
  const p = owner(selected, order);
  const group = family(p, order);
  const origin = names[owner(selected, ids)];
  $('#readout').textContent = sid(selected) + ' · ' + (shuffled ? origin + ' → ' : '') +
    names[p] + ' · ' + pct(means[selected]) + ' average';
  const years = settings[0];
  const paths = data.trajectories;
  $('#segment').replaceChildren(...ids.map(i =>
    new Option(sid(i) + ' · ' + names[owner(i, order)] + ' · ' + pct(means[i]), i)));
  $('#segment').value = String(selected);
  $('#level').textContent = sid(selected) + ' averages ' + pct(means[selected]) +
    '. That level describes one division. Variance compares all ' + 96*years + ' annual margins.';
  const trace = $('#trace');
  trace.replaceChildren();
  const w = trace.clientWidth;
  const values = group.flatMap(i => paths[i]);
  const low = Math.floor(Math.min(...values)/5)*5;
  const high = Math.ceil(Math.max(...values)/5)*5;
  const left = 55;
  const x = t => left + t*(w-left-14)/(years-1);
  const y = v => 112 - 96*(v-low)/(high-low || 1);
  const chart = svg(trace, 'svg', {width:w, viewBox:'0 0 '+w+' 140',
    role:'img', 'aria-label':sid(selected)+' annual margin (solid) and three siblings (dashed). Values in the table below.'});
  for (const v of [low, (low+high)/2, high]) {
    svg(chart, 'text', {x:0, y:y(v)+4, class:'tick'}, String(v).replace('-', '−')+'%');
    svg(chart, 'line', {x1:left-4, x2:w-8, y1:y(v), y2:y(v), class:'grid'});
  }
  paths[selected].forEach((_, t) => svg(chart, 'text', {x:x(t), y:134, 'text-anchor':'middle', class:'tick'}, 'Y'+(t+1)));
  for (const i of [...group.filter(i => i !== selected), selected]) {
    svg(chart, 'polyline', {points:paths[i].map((v,t) => x(t)+','+y(v)).join(' '),
      class:i === selected ? 'path mainpath' : 'path'});
  }
  paths[selected].forEach((v,t) => svg(chart, 'circle', {cx:x(t), cy:y(v), r:3.7, class:'marker'}));
  const table = document.createElement('table');
  row(table, ['Year', ...group.map(sid)], true);
  paths[selected].forEach((_, t) => row(table, [t+1, ...group.map(i => pct(paths[i][t]))]));
  $('#values').replaceChildren(table);
}

function results() {
  $('#guess').hidden = revealed;
  $('#results').hidden = !revealed;
  $('#eyebrow').textContent = 'Make a prediction';
  $('#finding').textContent = 'What varies most?';
  if (!revealed) return;
  const before = data.original;
  const fit = shuffled ? data.shuffled : before;
  const failed = !fit || !before;
  $('#eyebrow').textContent = shuffled ? 'Parent share · before → after' : 'Estimated share of variation';
  $('#estimates').hidden = failed;
  $('#range').hidden = failed;
  $('#boundary').textContent = '';
  if (failed) {
    $('#finding').textContent = 'Fit unavailable';
    $('#change').textContent = '';
    $('#explain').textContent = 'Cannot estimate shares for this panel. Try another setting.';
    return;
  }
  const largest = fit.estimate.indexOf(Math.max(...fit.estimate));
  const winner = sources[largest];
  $('#finding').textContent = shuffled ? 'Same margins, new parents' : winner + ' differences lead';
  if (!shuffled && largest === 3) $('#finding').textContent = 'Noise dominates';
  const change = $('#change');
  change.replaceChildren();
  if (shuffled) {
    change.append(element('span', pct(before.estimate[0])), element('span',' → '), element('strong',pct(fit.estimate[0])));
  } else {
    change.append(element('strong', pct(fit.estimate[largest])), element('small', ' of total variance'));
  }
  const explanation = [
    'Persistent differences between parent companies account for the largest share.',
    'Divisions keep their own distinct margins, even within the same family.',
    'A common shock moves margins across all families in the same year.',
    'Year-to-year fluctuations specific to each division outweigh persistent differences.'
  ];
  const response = guess === null ? '' : guess === largest ? 'You got it. ' : 'You picked ' + sources[guess].toLowerCase() + '. ';
  const shuffleNote = fit.estimate[0] > before.estimate[0]
    ? 'The share rose by chance. No division earned more or less under its new label.'
    : 'Only the groups changed. This cannot tell us how a new owner would affect margins.';
  $('#explain').textContent = shuffled ? shuffleNote : response + explanation[largest];
  $('#after').hidden = !shuffled;
  const body = $('#estimates tbody');
  body.replaceChildren();
  sources.forEach((source, i) => {
    const [lo, hi] = fit.ranges[i];
    const cells = [source, pct(data.known[i]), pct(before.estimate[i])];
    if (shuffled) cells.push(pct(fit.estimate[i]));
    cells.push(lo.toFixed(1)+'–'+pct(hi));
    const tr = row(body, cells);
    if (i === (shuffled ? 0 : largest)) tr.className = 'emphasis';
  });
  $('#range').textContent = 'Model = assumed shares. Fit = original estimates. Range = middle 90% of fits from 400 ' +
    (shuffled ? 'simulated panels after shuffling.' : 'simulated panels before shuffling.');
  if ([...before.raw, ...fit.raw].some(v => v < 0)) {
    $('#boundary').textContent = 'Negative estimates set to zero, then shares rescaled. See raw values in Methods.';
  }
}

function reveal(i) {
  guess = i;
  revealed = true;
  render();
  $('#finding').tabIndex = -1;
  $('#finding').focus();
}

sources.forEach((source, i) => {
  const button = element('button', source);
  button.onclick = () => reveal(i);
  $('#options').append(button);
});
$('#skip').onclick = () => reveal(null);
$('#shuffle').onclick = () => {
  shuffled = !shuffled;
  revealed = true;
  guess = null;
  render();
};
$('#expand').onclick = event => {
  expanded = !expanded;
  drawPlot();
  // The toggle moves by 18 rows. Keep keyboard users with the selected business.
  const dot = $('#plot .selected');
  if (event.detail === 0) dot.focus();
  else dot.scrollIntoView({block:'nearest', inline:'nearest'});
};
$('#reset').onclick = () => {
  $('details').open = false;
  start(0);
};
$$('[data-story]').forEach((button, i) => { button.onclick = () => start(i); });
controls.forEach((el, i) => {
  el.onchange = () => {
    const next = [...settings];
    next[i] = Number(el.value);
    if (!Object.hasOwn(panels.scenarios, next.join('-'))) {
      el.value = settings[i];
      return;
    }
    settings = next;
    guess = null;
    revealed = true;
    render();
  };
});
$('#segment').onchange = event => {
  const id = Number(event.target.value);
  if (ids.includes(id)) select(id);
};

$('#methods').onclick = () => {
  const [years, parent, noise] = settings;
  $('#current').textContent = (shuffled ? 'Shuffled' : 'Original') + ' families · ' +
    years*96 + ' fictional segment-year observations. Parent and segment IDs are one-based. Years run from 1 to ' + years + '.';
  $('#assumption-text').textContent = 'Current standard deviations in percentage points — parent ' + parent +
    ', segment 4, year 1.5, noise ' + noise + '. Model shares divide each squared SD by their sum. The fixed 12% level contributes no variance.';
  const table = document.createElement('table');
  row(table, shuffled ? ['Source', 'Original', 'Shuffled'] : ['Source', 'Original'], true);
  const format = (fit, i) => fit ? fit.raw[i].toFixed(3).replace('-', '−') : 'Fit failed';
  sources.forEach((source, i) => {
    const cells = [source, format(data.original, i)];
    if (shuffled) cells.push(format(data.shuffled, i));
    row(table, cells);
  });
  $('#raw').replaceChildren(table);
  $('#drawer').showModal();
  $('#drawer').scrollTop = 0;
};
$('#close').onclick = () => $('#drawer').close();
$('#download').onclick = () => {
  const csv = ['parent,segment,year,margin_pct'];
  order.forEach((i, slot) => data.trajectories[i].forEach((value, t) =>
    csv.push([1+Math.floor(slot/4), i+1, t+1, value.toFixed(6)].join(','))));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv.join('\r\n') + '\r\n'], {type:'text/csv'}));
  link.download = 'margins-' + settings.join('-') + (shuffled ? '-shuffled' : '') + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

start(0);
// Different page widths can give a one-column and two-column plot the same width.
let width = document.body.clientWidth;
new ResizeObserver(() => {
  if (document.body.clientWidth !== width) {
    width = document.body.clientWidth;
    drawPlot();
    detail();
  }
}).observe(document.body);
compact.addEventListener('change', drawPlot);
