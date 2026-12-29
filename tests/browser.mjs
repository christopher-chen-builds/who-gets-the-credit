import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const files = new Map();
for (const name of ['index.html', 'app.js', 'panels.js', 'style.css', 'mark.svg']) {
  files.set('/experiment/' + name, await readFile('dist/' + name));
}
const types = {js:'text/javascript', css:'text/css', html:'text/html', svg:'image/svg+xml'};
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (!files.has(path)) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type':types[path.split('.').pop()] + '; charset=utf-8'});
  res.end(files.get(path));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const host = 'http://127.0.0.1:' + server.address().port;
const url = host + '/experiment/index.html';
const source = 'https://elischolar.library.yale.edu/yurj/vol1/iss1/16/';
const failures = [];
const assets = new Set();
let browser;
try {
  browser = await chromium.launch({channel:'chrome', args:['--disable-background-networking']});
  console.log('Chrome ' + browser.version());
  const page = await browser.newPage({reducedMotion:'reduce', viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => {
    if (['error','warning'].includes(message.type())) failures.push(message.text());
  });
  page.on('response', r => { if (!r.ok()) failures.push(r.status() + ' ' + r.url()); });
  await page.route('**/*', route => {
    const req = new URL(route.request().url());
    if (req.origin === host && files.has(req.pathname)) {
      assets.add(req.pathname);
      return route.continue();
    }
    failures.push('Unexpected request ' + req.pathname);
    return route.abort();
  });
  const axe = await readFile('node_modules/axe-core/axe.min.js','utf8');
  async function audit(label) {
    await page.evaluate(axe);
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run(document, {runOnly:{type:'tag',
        values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
      return result.violations.map(v => [v.id, v.nodes.length, v.nodes[0].target, v.nodes[0].failureSummary]);
    });
    assert.deepEqual(violations, [], label + ' ' + JSON.stringify(violations));
    console.log('Accessibility scan passed · ' + label);
  }
  const get = s => page.locator(s);
  const click = s => get(s).click();
  const content = s => get(s).textContent();
  async function layout(label) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const problems = await page.evaluate(() => {
      const nodes = ['body','main','.stories','#analysis','#plot','#estimates','#drawer','.inputs','#values'];
      return nodes.filter(s => {
        const el = document.querySelector(s);
        return el.clientWidth && el.scrollWidth > el.clientWidth + 1;
      });
    });
    assert.deepEqual(problems, [], label + ' overflow ' + problems);
  }
  async function csv() {
    await click('#methods');
    const downloaded = page.waitForEvent('download');
    await click('#download');
    const file = await downloaded;
    const lines = (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/);
    assert.equal(lines.shift(), 'parent,segment,year,margin_pct');
    assert.equal(lines.length, 768);
    const records = new Map();
    const parents = new Map();
    const counts = Array(24).fill(0);
    for (const line of lines) {
      const [p,i,t,v] = line.split(',').map(Number);
      assert.ok(Number.isFinite(v) && p>=1 && p<=24 && i>=1 && i<=96 && t>=1 && t<=8);
      counts[p-1]++;
      assert.equal(parents.get(i) ?? p, p);
      parents.set(i,p);
      records.set(i+'-'+t, v);
    }
    assert.equal(records.size,768);
    assert.ok(counts.every(n => n===32));
    await page.keyboard.press('Escape');
    assert.equal(await get('dialog').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'methods');
    return {parents,records};
  }
  await page.goto(url+'?years=0&parent=bad#unknown');
  assert.equal(await get('.dot').count(), 96);
  const initialSegment = await get('#segment').inputValue();
  await click('#next-segment');
  assert.notEqual(await get('#segment').inputValue(),initialSegment);
  await click('#prev-segment');
  assert.equal(await get('#segment').inputValue(),initialSegment);
  assert.deepEqual(await get('a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href'))),
    ['#detail',source,source]);
  await audit('prediction');
  const original = await csv();
  await click('#shuffle');
  assert.equal(await content('#change'), '74.1% → 4.9%');
  assert.match(await content('#readout'), /Pine → Iris/);
  await audit('shuffled');
  const moved = await csv();
  assert.deepEqual(original.records, moved.records);
  assert.notDeepEqual(original.parents, moved.parents);
  await click('#shuffle');
  assert.deepEqual(await csv(), original);
  console.log('Original, shuffled and restored CSV files checked · 768 unique records each');
  await click('#methods');
  await audit('methods');
  await click('#close');
  for (const [i, label] of ['Parent','Segment','Year','Noise'].entries()) {
    await click('#reset');
    await page.getByRole('button',{name:label, exact:true}).click();
    assert.match(await content('#explain'), i ? /You picked/ : /You got it/);
  }
  await click('[data-story="1"]');
  await click('#skip');
  assert.match(await content('#change'), /71.7%/);
  assert.match(await content('#boundary'), /Negative/);
  await click('#methods');
  assert.match(await content('#raw'), /−0.766/);
  await click('#close');
  await click('[data-story="2"]');
  await click('#skip');
  assert.match(await content('#change'), /77.3%/);
  assert.equal(await get('#years').inputValue(), '3');
  await click('#reset');
  await click('.dot[data-id="34"]');
  assert.equal(await get('#segment').inputValue(), '34');
  await get('.selected.dot').focus();
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await get('#segment').inputValue(), '34');
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('dot')), true);
  await click('#selection a');
  await get('#segment').selectOption('95');
  assert.match(await content('#level'), /S96/);
  await click('summary');
  assert.equal(await get('#values tr').count(), 9);
  // Walk the real keyboard path, including rows absent from the collapsed DOM.
  async function traverse(key, count, expectedFamilies) {
    await get('.dot.selected').focus();
    const visited = new Set();
    const families = new Set();
    for (let i=0; i<count; i++) {
      const state = await page.evaluate(() => {
        const dot = document.activeElement;
        const box = dot.getBoundingClientRect();
        return {
          id:dot.dataset.id, family:dot.getAttribute('aria-label')?.split(' · ')[0],
          visible:box.top >= -1 && box.bottom <= innerHeight+1,
          current:dot.matches('.selected.dot[tabindex="0"]') &&
            dot.dataset.id === document.querySelector('#segment').value
        };
      });
      assert.ok(state.visible && state.current, JSON.stringify({key,i,state}));
      visited.add(state.id);
      families.add(state.family);
      await page.keyboard.press(key);
    }
    assert.equal(visited.size,count);
    assert.equal(families.size,expectedFamilies);
    assert.equal(await get('.dot.selected').getAttribute('data-id'), [...visited][0]);
  }

  async function geometry() {
    const issues = await page.evaluate(() => {
      const issues = [];
      const numeric = text => parseFloat(text.replace('−','-'));
      for (const chart of document.querySelectorAll('#plot svg')) {
        const ticks = [...chart.querySelectorAll('.tick')];
        const bounds = chart.getBoundingClientRect();
        const first = ticks[0], last = ticks.at(-1);
        const low = numeric(first.textContent), high = numeric(last.textContent);
        const left = +first.getAttribute('x'), right = +last.getAttribute('x');
        if (right <= left) issues.push('non-increasing margin axis');
        const boxes = ticks.map(t => t.getBoundingClientRect());
        if (boxes.some((box,i) => i && box.left < boxes[i-1].right)) issues.push('tick collision');
        for (const dot of chart.querySelectorAll('.dot')) {
          const label = dot.getAttribute('aria-label');
          const value = numeric(label.split(' · ')[2]);
          const x = dot.transform.baseVal.getItem(0).matrix.e;
          const projected = low+(x-left)/(right-left)*(high-low);
          const box = dot.getBoundingClientRect();
          if (Math.abs(projected-value) > .051 || label.includes('−0.0%') ||
              box.left < bounds.left || box.right > bounds.right ||
              box.top < bounds.top || box.bottom > bounds.bottom) issues.push(label);
          const cx = box.left+box.width/2, cy = box.top+box.height/2;
          if (cy > 0 && cy < innerHeight &&
              document.elementFromPoint(cx,cy)?.closest('.dot') !== dot) issues.push('blocked '+label);
        }
      }
      const trace = document.querySelector('#trace svg');
      const labels = [...trace.querySelectorAll('.tick')].slice(0,3);
      if (labels.some(label => label.getBBox().width >= +trace.querySelector('line').getAttribute('x1'))) {
        issues.push('trace label crosses grid');
      }
      return issues;
    });
    assert.deepEqual(issues,[]);
  }

  await click('#reset');
  await traverse('ArrowRight',96,24);
  await page.setViewportSize({width:320,height:600});
  await layout('keyboard resize');
  assert.ok(await get('.dot.selected:focus').count());
  await traverse('ArrowDown',24,24);
  await click('#shuffle');
  await traverse('ArrowUp',24,24);
  await click('#expand');
  await traverse('ArrowDown',24,24);
  await click('#expand');
  assert.equal(await get('.dot').count(),24);
  const hiddenId = await page.evaluate(() => [...document.querySelector('#segment').options]
    .find(option => !document.querySelector('.dot[data-id="'+option.value+'"]')).value);
  await get('#segment').selectOption(hiddenId);
  assert.equal(await get('.selected.dot').getAttribute('data-id'),hiddenId);
  assert.equal(await get('.related.dot').count(),4);
  const readout = await content('#readout');
  await click('#shuffle');
  assert.equal(await get('.selected.dot').getAttribute('data-id'),hiddenId);
  await click('#shuffle');
  assert.equal(await content('#readout'),readout);
  assert.equal(await get('.dot').count(),24);
  console.log('All 96 segments, all 24 families, keyboard focus and collapsed mobile selection passed');

  await click('[data-story="1"]');
  await click('#shuffle');
  assert.equal(await content('#change'),'0.0% → 2.7%');
  assert.match(await content('#explain'),/chance/);
  await click('#shuffle');
  assert.equal(await get('.original').count(),0);
  await click('#reset');
  await page.setViewportSize({width:961,height:1000});
  await get('#noise').selectOption('10');
  await get('#years').selectOption('3');
  await geometry();
  assert.match(await get('.dot[data-id="50"]').getAttribute('aria-label'),/−15\.2%/);
  const positions = () => get('.dot').evaluateAll(dots => dots.map(dot =>
    [dot.dataset.id,dot.transform.baseVal.getItem(0).matrix.e]).sort());
  const originalX = await positions();
  await click('#shuffle');
  assert.equal(await get('.original').count(),24);
  assert.deepEqual(await positions(),originalX);
  await geometry();
  await get('#years').selectOption('8');
  await get('#segment').selectOption('34');
  assert.match(await content('#readout'),/39\.2%/);
  assert.match(await content('#values'),/50\.9%/);
  await get('#segment').selectOption('17');
  assert.match(await content('#values'),/−31\.1%/);
  await geometry();
  await get('#years').selectOption('3');
  await get('#parent').selectOption('4');
  await get('#noise').selectOption('2');
  await geometry();
  await get('#parent').selectOption('1');
  await geometry();
  await page.setViewportSize({width:1200,height:630});
  await layout('compact quarters');
  await geometry();
  await click('.dot[data-id="39"]');
  assert.equal(await get('#segment').inputValue(),'39');
  console.log('Outliers, dense dot centers, tick spacing and shuffle-invariant x positions passed');
  for (const width of [320,390,651,720,768,961,1060,1200,1440]) {
    const height = ({390:844,768:1024,1200:630,1440:900})[width] || 800;
    await page.setViewportSize({width,height});
    await click('#reset');
    await layout('start '+width);
    await click('#shuffle');
    await layout('shuffle '+width);
    if (width <= 390) {
      assert.equal(await get('.dot').count(),24);
      await click('#expand');
      assert.equal(await get('.dot').count(),96);
      await click('#expand');
      await click('#methods');
      await layout('methods '+width);
      await click('#close');
    }
    if (width===390) await audit('phone');
    await page.evaluate(() => scrollTo(0,0));
    await page.mouse.move(0,0);
    if (process.env.CAPTURE && [1440,390,1200].includes(width)) {
      const type = ({1440:'desktop',390:'mobile',1200:'share'})[width];
      await page.screenshot({path:'docs/'+type+'.png'});
    }
    if (process.env.EVIDENCE && [320,768].includes(width)) {
      await page.screenshot({path:process.env.EVIDENCE+'/layout-'+width+'.png', fullPage:true});
    }
    console.log('Layout passed · '+width+' × '+height);
  }
  // An overflow-free page can still have a reversed axis or off-screen focus.
  async function focused(selector) {
    const state = await page.evaluate(s => {
      const el = document.activeElement;
      const box = el.getBoundingClientRect();
      return {matches:el.matches(s), visible:box.top >= -1 && box.bottom <= innerHeight+1 &&
        box.left >= -1 && box.right <= innerWidth+1, id:el.dataset.id};
    }, selector);
    assert.ok(state.matches && state.visible, selector+' '+JSON.stringify(state));
    return state.id;
  }
  for (const [width,height,zoom] of [[320,568,1],[780,1000,2],[1280,900,2],[1440,900,2]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(z => { document.documentElement.style.zoom = z; }, zoom);
    await click('#reset');
    await layout('selected segment '+width+' at '+zoom+'x');
    await get('#segment').selectOption('56');
    await get('#shuffle').focus();
    await page.keyboard.press('Tab');
    assert.equal(await focused('.selected.dot'),'56');
    await page.keyboard.press('ArrowUp');
    const id = await focused('.selected.dot');
    assert.notEqual(id,'56');
    const compact = width/zoom <= 650;
    assert.equal(await get('#expand').isVisible(),compact);
    if (compact) {
      for (const [key, total] of [['Enter',96],['Space',24]]) {
        await page.keyboard.press('Tab');
        await focused('#expand');
        await page.keyboard.press(key);
        assert.equal(await focused('.selected.dot'),id);
        assert.equal(await get('.dot').count(),total);
      }
    }
    await geometry();
    await page.keyboard.press('Tab');
    if (compact) await page.keyboard.press('Tab');
    await focused('#prev-segment');
    await page.keyboard.press('Enter');
    assert.notEqual(await get('#segment').inputValue(),id);
    await focused('#prev-segment');
    await page.keyboard.press('Tab');
    await focused('#next-segment');
    await page.keyboard.press('Space');
    assert.equal(await get('#segment').inputValue(),id);
    await focused('#next-segment');
    await page.keyboard.press('Tab');
    await focused('#selection a');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await focused('#segment');
    assert.equal(await get('#segment').inputValue(),id);
    await get('#skip').focus();
    await page.keyboard.press('Enter');
    await focused('#finding');
    await layout('revealed '+width+' at '+zoom+'x');
  }
  console.log('Keyboard expansion, selected history and result focus at narrow widths and 200% zoom passed');
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });
  // At both viewport widths the plot rounds to 600px, but its column count changes.
  await get('.dot.selected').focus();
  const selectedId = await get('#segment').inputValue();
  for (const [width,count] of [[636,24],[652,96],[636,24]]) {
    await page.setViewportSize({width,height:650});
    await layout('chart breakpoint '+width);
    assert.equal(await get('.dot').count(),count);
    assert.equal(await focused('.selected.dot'),selectedId);
  }
  await click('#shuffle');
  await page.setViewportSize({width:320,height:780});
  for (const y of ['3','5','8']) for (const p of ['1','4','8']) for (const n of ['2','5','10']) {
    for (const [s, value] of [['#years',y],['#parent',p],['#noise',n]]) {
      if (await get(s).inputValue() !== value) await get(s).selectOption(value);
    }
    assert.equal(await get('#estimates tbody tr').count(),4);
    assert.equal(await get('.mainpath').getAttribute('points').then(v => v.split(' ').length),Number(y));
    assert.doesNotMatch(await content('#results'), /undefined|NaN|Infinity/);
    await layout([y,p,n].join('-'));
    await geometry();
  }
  console.log('200% zoom and 27 settings at 320px passed');
  await page.route('**/panels.js', route => route.fulfill({
    contentType:'text/javascript',body:files.get('/experiment/panels.js').toString()+
      '\npanels.scenarios["8-8-2"].original = null;'}));
  await page.goto(url);
  await click('#skip');
  assert.equal(await content('#finding'), 'Fit unavailable');
  assert.ok(await get('#estimates').isHidden());
  assert.deepEqual(failures,[]);
  console.log('Failed-fit state passed. No unexpected requests, warnings or errors.', [...assets].sort());
  const offline = await browser.newPage();
  offline.on('pageerror', error => failures.push(error.message));
  await offline.context().setOffline(true);
  await offline.goto(pathToFileURL(process.cwd()+'/dist/index.html').href);
  await offline.locator('#shuffle').click({timeout:5000});
  assert.equal(await offline.locator('#change').textContent(), '74.1% → 4.9%');
  assert.deepEqual(failures,[]);
  console.log('Offline file launch passed');
} finally {
  await browser?.close();
  server.close();
}
