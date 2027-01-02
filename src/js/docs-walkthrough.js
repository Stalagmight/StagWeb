// Interactive file-walkthrough controller for docs pages declaring
// `layout: file-walkthrough` in front matter.
//
// Reads the canonical JSON straight from the Markdown's example code block,
// mounts it into the locked auto-folding right pane on wide screens, injects
// per-section syntax-highlighted excerpts on narrow screens, and upgrades the
// edit-diff and latency Markdown tables into visual widgets.

const cfgEl = document.getElementById('wt-config');
const pre = document.getElementById('wt-stalx');
const stage = document.getElementById('wt-stage');
const noteEl = document.getElementById('wt-note');
const prose = document.querySelector('.docs-prose');

if (cfgEl && pre && stage && prose) {
  const cfg = JSON.parse(cfgEl.textContent);
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const hl = src => {
    const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)|\b(true|false|null)\b|([{}\[\],:]+)/g;
    let out = '', at = 0, m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(at, m.index));
      at = re.lastIndex;
      if (m[1]) out += `<span class="${m[2] ? 'wt-k' : 'wt-s'}">${esc(m[1])}</span>` + (m[2] ? `<span class="wt-p">${m[2]}</span>` : '');
      else if (m[3]) out += `<span class="wt-n">${m[3]}</span>`;
      else if (m[4]) out += `<span class="wt-b">${m[4]}</span>`;
      else out += `<span class="wt-p">${m[5]}</span>` + (m[5].endsWith(',') ? '<wbr>' : '');
    }
    return out + esc(src.slice(at));
  };

  // 1. Extract the canonical example from the Markdown section (`exampleHeading`)
  const exHead = cfg.exampleHeading ? document.getElementById(cfg.exampleHeading) : null;
  let raw = '';
  if (exHead) {
    let cur = exHead.nextElementSibling;
    const toHide = [exHead];
    while (cur && !/^H[12]$/.test(cur.tagName)) {
      const code = cur.tagName === 'PRE' ? cur.querySelector('code') || cur : null;
      if (code && !raw) raw = code.textContent;
      toHide.push(cur);
      cur = cur.nextElementSibling;
    }
    toHide.forEach(n => n.classList.add('wt-hidden-source'));
  }

  const lines = raw.replace(/\n$/, '').split('\n');
  pre.innerHTML = lines.map((l, i) => `<span class="l" data-n="${i + 1}">${hl(l)}\n</span>`).join('');
  const spans = [...pre.querySelectorAll('.l')];

  // Copy button
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const t = document.createElement('textarea');
      t.value = text;
      t.style.cssText = 'position:fixed;opacity:0';
      document.body.append(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      return ok;
    }
  }
  document.querySelectorAll('[data-wt-copy]').forEach(btn => {
    const label = btn.textContent;
    btn.addEventListener('click', async () => {
      btn.textContent = (await copyText(raw)) ? 'Copied' : 'Copy failed';
      setTimeout(() => { btn.textContent = label; }, 1600);
    });
  });

  const parseRange = s => new Set(String(s || '').split(',').filter(Boolean).flatMap(r => {
    const [a, b = a] = r.split('-').map(Number);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }));

  function formatLineLabel(nums) {
    const parts = [];
    let s = nums[0], e = s;
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === e + 1) e = nums[i];
      else { parts.push(s === e ? String(s) : `${s}-${e}`); s = e = nums[i]; }
    }
    parts.push(s === e ? String(s) : `${s}-${e}`);
    return `${nums.length === 1 ? 'line ' : 'lines '}${parts.join(', ')}`;
  }

  function renderExcerpt(set) {
    const nums = [...set].sort((a, b) => a - b);
    if (!nums.length) return '';
    let body = '';
    for (let i = 0; i < nums.length; i++) {
      const n = nums[i];
      if (i > 0 && n > nums[i - 1] + 1) {
        body += `<span class="il-gap">... lines ${nums[i - 1] + 1}-${n - 1} ...</span>`;
      }
      body += `<span class="il" data-n="${n}">${hl(lines[n - 1] || '')}</span>`;
    }
    return `<div class="wt-inline-head">${esc(cfg.filename || 'example.stalx')} / ${formatLineLabel(nums)}</div><pre>${body}</pre>`;
  }

  // 2. Wrap prose sections into `.wt-step` elements keyed by heading ID
  const stepMap = cfg.steps || {};
  const steps = [];

  // Lead paragraphs before the first h2 form the intro step
  const firstH2 = prose.querySelector('h2');
  if (firstH2) {
    const introWrap = document.createElement('div');
    introWrap.className = 'wt-step';
    introWrap.dataset.lines = '';
    introWrap.dataset.note = cfg.defaultNote || '';
    const nodes = [];
    for (let n = prose.firstChild; n && n !== firstH2; n = n.nextSibling) nodes.push(n);
    prose.insertBefore(introWrap, firstH2);
    nodes.forEach(n => introWrap.append(n));
    introWrap.set = new Set();
    steps.push(introWrap);
  }

  for (const [id, meta] of Object.entries(stepMap)) {
    const heading = document.getElementById(id);
    if (!heading) continue;
    const lvl = Number(heading.tagName.slice(1));
    const wrap = document.createElement('section');
    wrap.className = 'wt-step';
    wrap.dataset.forId = id;
    wrap.dataset.lines = meta.lines || '';
    wrap.dataset.note = meta.note || cfg.defaultNote || '';
    if (meta.mobileLines) wrap.dataset.mobileLines = meta.mobileLines;
    heading.parentNode.insertBefore(wrap, heading);
    wrap.append(heading);
    let next = wrap.nextElementSibling;
    while (next && !next.classList.contains('wt-hidden-source')) {
      if (/^H[1-6]$/.test(next.tagName) && Number(next.tagName.slice(1)) <= lvl) break;
      const cur = next;
      next = cur.nextElementSibling;
      wrap.append(cur);
    }
    wrap.set = parseRange(wrap.dataset.lines);
    const mset = wrap.dataset.mobileLines ? parseRange(wrap.dataset.mobileLines) : wrap.set;
    if (mset.size) {
      const box = document.createElement('div');
      box.className = 'wt-inline-code';
      box.innerHTML = renderExcerpt(mset);
      wrap.append(box);
    }
    steps.push(wrap);
  }

  // 3. Upgrade the "What one edit changes" table into two-bar red/green controls
  let editIdx = null;
  let editButtons = [];
  let editSay = null;
  let editInline = null;
  const editsStep = steps.find(s => s.dataset.forId === cfg.editsHeading) || null;
  const edits = Array.isArray(cfg.edits) ? cfg.edits : [];
  if (editsStep && edits.length) {
    const tblWrap = editsStep.querySelector('.docs-table');
    if (tblWrap) {
      const maxVal = Math.max(1, ...edits.map(e => Math.max(e.removed || 0, e.added || 0)));
      const frag = document.createDocumentFragment();
      const key = document.createElement('div');
      key.className = 'wt-edits-key';
      key.innerHTML = '<span><i class="wt-removed"></i>Removed</span><span><i class="wt-added"></i>Added</span>';
      frag.append(key);

      const ul = document.createElement('ul');
      ul.className = 'wt-edits';
      edits.forEach((e, i) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', 'false');
        const wRm = ((e.removed || 0) / maxVal) * 100;
        const wAd = ((e.added || 0) / maxVal) * 100;
        btn.innerHTML =
          `<span>${esc(e.label)}</span>` +
          `<span class="bars" aria-hidden="true">` +
            `<span class="bar-track"><i class="wt-bar-removed" style="width:${wRm}%"></i></span>` +
            `<span class="bar-track"><i class="wt-bar-added" style="width:${wAd}%"></i></span>` +
          `</span>` +
          `<span class="counts" aria-label="${e.removed} removed, ${e.added} added">` +
            `<span class="${e.removed ? 'wt-count-removed' : 'wt-count-zero'}">${e.removed}</span>` +
            `<span class="${e.added ? 'wt-count-added' : 'wt-count-zero'}">${e.added}</span>` +
          `</span>`;
        btn.addEventListener('click', () => {
          editIdx = editIdx === i ? null : i;
          if (editIdx !== null && active !== editsStep) {
            active = editsStep;
            steps.forEach(t => t.classList.toggle('on', t === editsStep));
          }
          paint();
        });
        editButtons.push(btn);
        li.append(btn);
        ul.append(li);
      });
      frag.append(ul);

      editSay = document.createElement('p');
      editSay.className = 'wt-say';
      frag.append(editSay);

      editInline = document.createElement('div');
      editInline.className = 'wt-inline-code';
      frag.append(editInline);

      tblWrap.replaceWith(frag);
    }
  }

  // 4. Upgrade the "Measured performance" table into the 0..125 ms column chart
  const perfStep = steps.find(s => s.dataset.forId === cfg.perfHeading) || null;
  if (perfStep) {
    const tblWrap = perfStep.querySelector('.docs-table');
    const rows = tblWrap ? [...tblWrap.querySelectorAll('tbody tr')] : [];
    if (rows.length === 4) {
      const items = rows.map(tr => {
        const tds = [...tr.querySelectorAll('td')].map(td => td.textContent.trim());
        return { op: tds[0], size: tds[1], oldV: parseFloat(tds[2]), newV: parseFloat(tds[3]), ratio: tds[4] };
      });
      const chart = document.createElement('div');
      chart.className = 'wt-perf-chart';
      chart.innerHTML =
        `<div class="wt-perf-key">` +
          `<div class="wt-perf-swatches"><span><i class="old"></i>Pre-v2 SQLite</span><span><i class="new"></i>.stalx v2 JSON</span></div>` +
          `<span class="wt-perf-unit">Latency in milliseconds (ms)</span>` +
        `</div>` +
        `<div class="wt-perf-frame">` +
          `<div class="wt-perf-axis" aria-hidden="true">` +
            `<span class="t125">125 ms</span><span class="t100">100 ms</span><span class="t50">50 ms</span><span class="t0">0 ms</span>` +
          `</div>` +
          `<div class="wt-cols">` +
            items.map(it =>
              `<div><div class="plot">` +
                `<div><span>${it.oldV}</span><i class="old" style="--v:${it.oldV}"></i></div>` +
                `<div><span>${it.newV}</span><i class="new" style="--v:${it.newV}"></i></div>` +
              `</div><p><strong>${esc(it.ratio)}</strong>${esc(it.op)}<br>${esc(it.size)}</p></div>`
            ).join('') +
          `</div>` +
        `</div>`;
      tblWrap.replaceWith(chart);
    }
  }

  // 5. Locked auto-folding camera engine
  const wide = matchMedia('(min-width: 921px)');
  let active = null;

  function clearFolds() {
    pre.querySelectorAll('.fold-seam').forEach(el => el.remove());
    spans.forEach(l => l.classList.remove('folded'));
  }

  function applyAutoFold(set) {
    clearFolds();
    if (!wide.matches || !set.size) return;
    const keep = new Set();
    set.forEach(n => {
      for (let d = -2; d <= 2; d++) {
        const k = n + d;
        if (k >= 1 && k <= spans.length) keep.add(k);
      }
    });
    const nums = [...set].sort((a, b) => a - b);
    const rawSpan = (spans[nums[nums.length - 1] - 1].offsetTop + spans[nums[nums.length - 1] - 1].offsetHeight) - spans[nums[0] - 1].offsetTop;
    if (rawSpan <= stage.clientHeight - 72) return;

    let i = 1;
    while (i <= spans.length) {
      if (keep.has(i)) { i++; continue; }
      let j = i;
      while (j <= spans.length && !keep.has(j)) j++;
      const runLen = j - i;
      if (runLen >= 4) {
        for (let k = i; k < j; k++) spans[k - 1].classList.add('folded');
        const seam = document.createElement('span');
        seam.className = 'fold-seam';
        seam.textContent = `... ${runLen} lines (${i}-${j - 1}) hidden to keep all focused lines in view ...`;
        spans[i - 1].parentNode.insertBefore(seam, spans[i - 1]);
      }
      i = j;
    }
  }

  function positionCamera(set) {
    if (!wide.matches) { pre.style.transform = 'translateY(0px)'; return; }
    const stageH = stage.clientHeight;
    const preH = pre.scrollHeight;
    const maxShift = Math.max(0, preH - stageH);
    if (!set.size) {
      const docMax = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      const prog = Math.min(1, Math.max(0, scrollY / docMax));
      pre.style.transform = `translateY(${-Math.round(prog * maxShift)}px)`;
      return;
    }
    const visibleHits = spans.filter((l, idx) => set.has(idx + 1) && !l.classList.contains('folded'));
    if (!visibleHits.length) return;
    const topA = visibleHits[0].offsetTop;
    const lastEl = visibleHits[visibleHits.length - 1];
    const botB = lastEl.offsetTop + lastEl.offsetHeight;
    const spanH = botB - topA;
    const targetY = spanH <= stageH - 36 ? topA - (stageH - spanH) / 2 : topA - 24;
    const clamped = Math.max(0, Math.min(maxShift, targetY));
    pre.style.transform = `translateY(${-Math.round(clamped)}px)`;
  }

  function light(set, text) {
    pre.classList.toggle('focus', set.size > 0);
    spans.forEach((l, i) => l.classList.toggle('hit', set.has(i + 1)));
    applyAutoFold(set);
    if (noteEl) noteEl.textContent = text;
    positionCamera(set);
  }

  function paint() {
    if (editSay) editSay.textContent = editIdx === null ? '' : edits[editIdx].note;
    if (editInline) {
      if (editIdx === null || !edits[editIdx].lines) editInline.innerHTML = '';
      else editInline.innerHTML = renderExcerpt(parseRange(edits[editIdx].lines));
    }
    editButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === editIdx)));
    if (active && active === editsStep && editIdx !== null) {
      light(parseRange(edits[editIdx].lines), edits[editIdx].note);
    } else if (active) {
      light(active.set, active.dataset.note);
    }
  }

  function track() {
    const y = innerHeight * 0.40;
    let s = steps[0];
    for (const t of steps) if (t.getBoundingClientRect().top < y) s = t;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) s = steps[steps.length - 1];
    if (s !== active) {
      active = s;
      steps.forEach(t => t.classList.toggle('on', t === s));
      paint();
    } else if (active && !active.set.size && !(active === editsStep && editIdx !== null)) {
      positionCamera(active.set);
    }
  }

  addEventListener('scroll', track, { passive: true });
  addEventListener('resize', () => { if (active) paint(); });
  track();

  pre.addEventListener('click', e => {
    const l = e.target.closest('.l');
    if (!l || String(getSelection())) return;
    const n = +l.dataset.n;
    const s = steps.filter(t => t.set.has(n)).sort((a, b) => a.set.size - b.set.size)[0];
    if (s) scrollTo({ top: s.getBoundingClientRect().top + scrollY - innerHeight * 0.24 });
  });
}
