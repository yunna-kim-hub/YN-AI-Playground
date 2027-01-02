(() => {
  const C = globalThis.SubNoteCore;
  const Store = globalThis.SubNoteStore;
  const PANEL_TABS = { subs: '자막', words: '단어', saved: '저장됨' };
  const POS = { noun: '명사', verb: '동사', adjective: '형용사', adverb: '부사', preposition: '전치사', conjunction: '접속사', pronoun: '대명사', interjection: '감탄사', phrase: '구', abbreviation: '약어' };
  const ICON = {
    mark: '<svg class="mark" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-5-6 5z"/></svg>',
    replay: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/></svg>',
    tune: '<svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  };

  let cfg = { ...Store.DEFAULTS };
  let saved = new Map();        // id -> 저장 항목
  const removed = new Map();    // 저장 해제한 항목 (다시 저장하면 메모까지 복구)
  const titles = new Map();     // movieId -> 작품명
  const mtCache = new Map();    // 영어 -> Promise<번역>

  let movieId = null, tracks = [], chosen = {}, loadKey = '', loadSeq = 0;
  let mode = 'none';            // none | track | live
  let cues = [], trans = [];
  let koPending = false;        // 공식 번역 자막을 기다리는 중 (그동안 기계번역하지 않음)
  let shown = -1;               // 화면에 표시 중인 자막 번호
  let pausedAt = -1, holding = false;   // 자동 멈춤
  let nav = null;               // 이동 중 { idx, time, until }
  let live = null;              // 실시간 모드에서 지금 떠 있는 자막
  let hover = null, hoverUsed = false;  // 마우스를 올려 멈춘 상태
  let speedSet = '', tab = 'subs', lastMouse = 0, lastScroll = 0;

  const video = () => document.querySelector('.watch-video video, video');
  const now = () => (video()?.currentTime ?? 0) - cfg.offset;
  const toPage = (type, data) => window.postMessage({ subnote: 'content', type, ...data }, location.origin);

  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'icon') n.innerHTML = ICON[v];
      else if (k === 'tip') { n.dataset.tip = v; n.setAttribute('aria-label', v); }
      else n[k] = v;
    }
    n.append(...kids.filter((x) => x != null && x !== false));
    return n;
  }

  async function ask(msg) {
    if (!chrome.runtime?.id) throw new Error('확장 프로그램이 업데이트됐습니다. 페이지를 새로고침해 주세요.');
    const r = await chrome.runtime.sendMessage(msg);
    if (!r || r.error) throw new Error(r?.error || '응답 없음');
    return r.data;
  }

  // ───────── 화면 구성 ─────────
  const host = el('subnote-root');
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(globalThis.SUBNOTE_CSS);
  shadow.adoptedStyleSheets = [sheet];

  const power = el('button', { className: 'power', onclick: () => set({ enabled: !cfg.enabled }) });
  const pill = el('div', { className: 'pill', hidden: true }, power,
    el('button', { icon: 'tune', title: '자막노트 설정', onclick: () => openPanel('settings') }));
  const enLine = el('div', { className: 'en', lang: 'en' });
  const koLine = el('div', { className: 'ko', lang: 'ko' });
  const saveBtn = el('button', { className: 'side save', icon: 'mark', tip: '문구 저장 (B)', onclick: () => toggleSave(shown) });
  const pop = el('div', { className: 'pop', hidden: true });
  const box = el('div', { className: 'box', hidden: true },
    el('button', { className: 'side replay', icon: 'replay', tip: '다시 듣기 (S)', onclick: () => go(shown) }), enLine, koLine, saveBtn, pop);
  const subs = el('div', { className: 'subs' }, box);
  const head = el('div', { className: 'head' });
  const bar = el('div', { className: 'bar' });
  const list = el('div', { className: 'list', onwheel: () => { lastScroll = Date.now(); } });
  const panel = el('div', { className: 'panel', hidden: true }, head, bar, list);
  const toastBox = el('div', { className: 'toast', hidden: true });
  toastBox.setAttribute('role', 'status');
  const root = el('div', { className: 'root' }, subs, panel, pill, toastBox);
  shadow.append(root);

  // 자막노트를 누른 것이 넷플릭스의 재생/멈춤으로 이어지지 않게 막는다
  for (const t of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'keypress']) {
    host.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  }

  let toastTimer;
  function toast(msg) {
    toastBox.textContent = msg;
    toastBox.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastBox.hidden = true; }, 2000);
  }

  const set = (patch) => {
    Object.assign(cfg, patch);
    applySettings();
    Store.setSettings(patch).catch((e) => toast(e.message));
  };

  function applySettings() {
    const on = cfg.enabled && !!movieId;
    document.documentElement.classList.toggle('subnote-on', on && mode !== 'none');
    document.documentElement.classList.toggle('subnote-panel', on && cfg.panel);
    root.classList.toggle('panel-open', on && cfg.panel);
    root.style.setProperty('--size', cfg.fontSize + 'px');
    power.replaceChildren(el('span', { icon: 'mark' }), `자막노트 ${cfg.enabled ? '켜짐' : '꺼짐'}`);
    power.classList.toggle('on', cfg.enabled);
    power.setAttribute('aria-pressed', cfg.enabled);
    panel.hidden = !(on && cfg.panel);
    if (!on) { closePop(); show(-1); } else if (shown >= 0) renderLine();
    renderPanel();
  }

  // ───────── 자막 불러오기 ─────────
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.subnote !== 'page') return;
    if (e.data.type === 'tracks' && e.data.movieId === movieId && Array.isArray(e.data.tracks)) {
      tracks = e.data.tracks;
      loadTracks();
    }
  });

  function hydrate(track) {
    return new Promise((resolve) => {
      const id = movieId;
      const done = (url) => { clearTimeout(timer); window.removeEventListener('message', on); resolve(url); };
      const on = (e) => {
        if (e.source === window && e.data?.subnote === 'page' && e.data.type === 'hydrated' && e.data.trackId === track.id && e.data.movieId === id) done(e.data.url);
      };
      const timer = setTimeout(() => done(null), 15000);
      window.addEventListener('message', on);
      toPage('hydrate', { movieId: id, trackId: track.id });
    });
  }

  async function fetchCues(track) {
    if (!track) return null;
    const url = track.url || await hydrate(track);
    if (!url) return null;
    const list = C.parseSubtitle(await ask({ type: 'subtitle', url }));
    return list.length ? list : null;
  }

  const pick = (which) => C.pickTrack(tracks, cfg[which + 'Lang'], cfg[which + 'Cc']);

  async function loadTracks() {
    const p = pick('primary'), s = pick('secondary');
    const key = [movieId, p?.id, s?.id].join('|');
    if (key === loadKey) return;
    loadKey = key;
    chosen = { primary: p, secondary: s };
    const seq = ++loadSeq;
    const safe = (t) => fetchCues(t).catch((e) => { console.warn('[자막노트]', e.message); return null; });
    const second = safe(s);
    const first = await safe(p);
    if (seq !== loadSeq) return;
    if (first) {
      mode = 'track'; live = null; cues = first; trans = []; koPending = true; shown = -1; nav = null;
      applySettings();
      const ko = await second;
      if (seq !== loadSeq) return;
      koPending = false;
      trans = ko ? C.alignTranslations(cues, ko) : [];
      if (shown >= 0) renderLine();
      renderPanel();
    } else if (mode === 'track') { mode = 'none'; cues = []; trans = []; show(-1); applySettings(); } else renderPanel();
  }

  function enter(id) {
    movieId = id; tracks = []; chosen = {}; loadKey = ''; loadSeq++; mode = 'none'; cues = []; trans = []; koPending = false;
    live = null; nav = null; hover = null; pausedAt = -1; holding = false; removed.clear();
    show(-1);
    applySettings();
    if (id) toPage('tracks', { movieId: id });
  }

  // 자막 파일을 못 얻으면 화면에 뜨는 넷플릭스 자막을 그대로 읽는다
  function readLive() {
    const text = [...document.querySelectorAll('.player-timedtext-text-container')].map((c) => {
      const copy = c.cloneNode(true);
      copy.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
      return copy.textContent.trim();
    }).filter(Boolean).join('\n');
    const t = now();
    if (live && live.text === text) return cues.indexOf(live);
    if (live && live.end === Infinity) live.end = t > live.start && t - live.start < 15 ? t : live.start + 3;
    live = null;
    if (!text) return -1;
    live = cues.find((c) => c.text === text && Math.abs(c.start - t) < 1.5);
    if (!live) {
      live = { start: t, end: Infinity, text };
      cues.splice(C.lastStarted(cues, t) + 1, 0, live);
      shown = -2; // 번호가 밀렸으므로 다시 그리게 한다
      if (mode === 'none') { mode = 'live'; applySettings(); } else renderPanel();
    }
    return cues.indexOf(live);
  }

  // ───────── 번역 ─────────
  function machine(text) {
    if (!mtCache.has(text)) {
      const p = ask({ type: 'translate', text: C.oneLine(text), from: cfg.primaryLang, to: cfg.secondaryLang }).then((r) => r.text);
      p.catch(() => setTimeout(() => mtCache.delete(text), 10000));
      mtCache.set(text, p);
    }
    return mtCache.get(text);
  }

  async function translationOf(i) {
    if (trans[i]) return { text: trans[i], machine: false };
    const text = cues[i]?.text;
    if (koPending || !cfg.machineTranslate || !text || !/[A-Za-z\u00c0-\u024f]/.test(text.replace(/\[[^\]]*\]/g, ''))) return { text: '', machine: false };
    return { text: await machine(text), machine: true };
  }

  // ───────── 자막 표시 ─────────
  function show(i) {
    if (i === shown) return;
    shown = i;
    closePop();
    box.hidden = i < 0;
    if (i >= 0) renderLine();
    markRow();
    if (i >= 0 && mode === 'track' && cues[i + 1]) translationOf(i + 1).catch(() => {});
  }

  function wordSpans(text) {
    return C.tokenize(text).map((t) => {
      if (!t.word) return t.text;
      return el('span', { className: 'w' + (saved.has('word-' + t.word) ? ' known' : ''), textContent: t.text, onclick: () => lookup(t.word) });
    });
  }

  function renderLine() {
    const c = cues[shown];
    if (!c) return;
    enLine.replaceChildren(...wordSpans(c.text));
    const isSaved = saved.has(phraseId(c));
    box.classList.toggle('saved', isSaved);
    saveBtn.classList.toggle('on', isSaved);
    saveBtn.dataset.tip = isSaved ? '저장 해제 (B)' : '문구 저장 (B)';
    koLine.className = 'ko' + (cfg.blurTranslation ? ' blur' : '');
    koLine.hidden = true;
    if (!cfg.showTranslation) return;
    translationOf(shown).then((tr) => {
      if (cues[shown] !== c || !tr.text || !cfg.showTranslation) return;
      koLine.replaceChildren(tr.text, tr.machine ? el('small', { textContent: '기계번역' }) : '');
      koLine.hidden = false;
    }).catch(() => {});
  }

  function resume() {
    const h = hover;
    hover = null;
    if (h) video()?.play().catch(() => {});
  }
  box.addEventListener('mousemove', () => {
    const v = video();
    if (!cfg.hoverPause || hoverUsed || !v || v.paused) return;
    hoverUsed = true; hover = true;
    v.pause();
  });
  box.addEventListener('mouseleave', () => { hoverUsed = false; if (pop.hidden) resume(); });

  function closePop() {
    if (pop.hidden) return;
    pop.hidden = true;
    if (!box.matches(':hover')) resume();
  }
  shadow.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && !e.target.classList?.contains('w')) closePop(); });

  function speak(text) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = cfg.primaryLang === 'en' ? 'en-US' : cfg.primaryLang;
    speechSynthesis.speak(u);
  }

  async function lookup(word, index = shown) {
    const c = cues[index];
    if (!c) return;
    const v = video();
    if (v && !v.paused) { v.pause(); hover = true; }
    pop.hidden = false;
    pop.replaceChildren(el('h3', { textContent: word }), el('p', { textContent: '찾는 중…' }));
    let r;
    try {
      r = await ask({ type: 'translate', text: word, dict: true, from: cfg.primaryLang, to: cfg.secondaryLang });
    } catch (e) {
      r = { text: '', ipa: '', dict: [], defs: [], error: e.message };
    }
    if (pop.hidden || pop.querySelector('h3')?.textContent !== word) return;
    const meaning = r.dict.length ? r.dict.map((d) => `(${POS[d.pos] || d.pos}) ${d.words.join(', ')}`).join(' / ') : r.text;
    const btn = el('button', { className: 'primary' });
    const label = () => { btn.textContent = saved.has('word-' + word) ? '저장 해제' : '단어 저장'; };
    btn.onclick = async () => { await toggleWord(word, meaning, c); label(); };
    label();
    pop.replaceChildren(
      el('h3', { textContent: word }), el('span', { className: 'ipa', textContent: r.ipa ? `/${r.ipa}/` : '' }),
      el('div', { className: 'main', textContent: r.error ? `사전을 불러오지 못했습니다. ${r.error}` : r.text }),
      ...r.dict.map((d) => el('p', {}, el('span', { className: 'pos', textContent: POS[d.pos] || d.pos }), d.words.join(', '))),
      ...r.defs.slice(0, 3).map((d) => el('p', { className: 'def', textContent: d.def })),
      el('div', { className: 'acts' }, btn, el('button', { textContent: '발음 듣기', onclick: () => speak(word) })),
    );
  }

  // ───────── 저장 ─────────
  const phraseId = (c) => `phrase-${movieId}-${Math.round(c.start * 1000)}`;
  const base = (c) => ({ movieId, title: titles.get(movieId) || '', start: c.start, end: Number.isFinite(c.end) ? c.end : c.start + 3, note: '', savedAt: Date.now() });

  async function commit(id, make, label) {
    try {
      if (saved.has(id)) {
        removed.set(id, saved.get(id));
        await Store.remove(id);
        saved.delete(id);
        toast(`${label} 저장을 해제했습니다`);
      } else {
        const entry = removed.get(id) || make();
        await Store.put(entry);
        saved.set(id, entry);
        toast(`${label}를 저장했습니다`);
      }
      if (shown >= 0) renderLine();
      renderPanel();
    } catch (e) {
      toast(`저장하지 못했습니다. ${chrome.runtime?.id ? e.message : '페이지를 새로고침해 주세요.'}`);
    }
  }

  async function toggleSave(i) {
    const c = cues[i];
    if (!c) return toast('저장할 자막이 없습니다');
    const id = phraseId(c);
    const around = { prev: cues[i - 1]?.text || '', next: cues[i + 1]?.text || '' };
    const info = base(c);
    await commit(id, () => ({ id, kind: 'phrase', text: c.text, translation: trans[i] || '', context: '', machine: false, ...around, ...info }), '문구');
    // 번역은 기다리지 않고 저장한 다음 채워 넣는다
    if (!saved.has(id) || saved.get(id).translation || (!koPending && !cfg.machineTranslate)) return;
    for (let n = 0; koPending && n < 200; n++) await new Promise((r) => setTimeout(r, 100));
    const official = cues[i] === c ? trans[i] : '';
    const text = official || cfg.machineTranslate && await machine(c.text).catch(() => '');
    const entry = saved.get(id);
    if (text && entry && !entry.translation) {
      const next = { ...entry, translation: text, machine: !official };
      await Store.put(next);
      saved.set(id, next);
    }
  }

  const toggleWord = (word, meaning, c) => commit('word-' + word, () => ({
    id: 'word-' + word, kind: 'word', text: word, translation: meaning, context: c.text, prev: '', next: '', machine: true, ...base(c),
  }), '단어');

  // ───────── 이동과 재생 ─────────
  function seek(time, idx = -1) {
    nav = { idx, time, until: Date.now() + 1500 };
    pausedAt = -1; holding = false; hover = null;
    toPage('seek', { time: Math.max(0, time + cfg.offset) });
    video()?.play().catch(() => {});
  }
  function go(i) {
    if (cues[i]) seek(cues[i].start + 0.01, i);
  }
  const here = () => (nav && nav.idx >= 0 ? nav.idx : holding ? shown : C.lastStarted(cues, now()));

  const KEYS = {
    KeyA: () => go(Math.max(0, here() - 1)),
    KeyS: () => go(Math.max(0, here())),
    KeyD: () => go(here() + 1),
    KeyB: () => toggleSave(shown >= 0 ? shown : here()),
    KeyQ: () => { set({ autoPause: !cfg.autoPause }); toast(`자동 멈춤 ${cfg.autoPause ? '켜짐' : '꺼짐'}`); },
    KeyT: () => { set({ showTranslation: !cfg.showTranslation }); toast(`번역 ${cfg.showTranslation ? '표시' : '숨김'}`); },
    KeyP: () => set({ panel: !cfg.panel }),
    BracketLeft: () => changeSpeed(-0.1),
    BracketRight: () => changeSpeed(0.1),
  };
  function changeSpeed(d) {
    set({ speed: Math.min(2, Math.max(0.5, Math.round((cfg.speed + d) * 10) / 10)) });
    toast(`재생 속도 ${cfg.speed}배`);
  }
  // e.code를 써서 한글 입력 상태에서도 동작한다
  window.addEventListener('keydown', (e) => {
    if (!movieId || !cfg.enabled || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const target = e.composedPath()[0];
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName) || target?.isContentEditable) return;
    if (e.code === 'Escape' && !pop.hidden) { e.stopImmediatePropagation(); return closePop(); }
    if (!KEYS[e.code]) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) KEYS[e.code]();
  }, true);

  // ───────── 오른쪽 패널 ─────────
  function openPanel(name) {
    tab = name;
    set({ panel: true, enabled: true });
  }

  function renderPanel() {
    if (panel.hidden) return;
    head.replaceChildren(
      ...Object.entries(PANEL_TABS).map(([k, name]) => el('button', { className: 'tab' + (tab === k ? ' on' : ''), textContent: name, onclick: () => { tab = k; renderPanel(); } })),
      el('span', { className: 'gap' }),
      el('button', { className: 'ico' + (tab === 'settings' ? ' on' : ''), icon: 'tune', title: '설정', onclick: () => { tab = 'settings'; renderPanel(); } }),
      el('button', { className: 'ico', icon: 'book', title: '문구장 열기 · 내보내기', onclick: () => ask({ type: 'library' }).catch((e) => toast(e.message)) }),
      el('button', { className: 'ico', icon: 'close', title: '패널 닫기 (P)', onclick: () => set({ panel: false }) }),
    );
    const status = { none: '자막 찾는 중', track: chosen.secondary && trans.length ? '공식 한국어 자막' : '기계번역', live: '실시간 자막 읽기' }[mode];
    bar.replaceChildren(
      el('button', { className: 'ap' + (cfg.autoPause ? ' on' : ''), textContent: '자동 멈춤', title: '문장이 끝날 때마다 멈춤 (Q)', onclick: KEYS.KeyQ }),
      el('button', { className: 'ap', textContent: '−', title: '느리게 ([)', onclick: KEYS.BracketLeft }), `${cfg.speed}배`,
      el('button', { className: 'ap', textContent: '+', title: '빠르게 (])', onclick: KEYS.BracketRight }),
      el('span', { className: 'gap' }), status,
    );
    const top = list.dataset.tab === tab ? list.scrollTop : 0;
    list.dataset.tab = tab;
    list.replaceChildren(...{ subs: subRows, words: wordRows, saved: savedRows, settings: settingRows }[tab]());
    list.scrollTop = top;
    markRow();
  }

  const empty = (text) => [el('p', { className: 'empty', textContent: text })];

  function row(text, sub, on, goto, mark) {
    return el('div', { className: 'row' },
      el('button', { className: 'go', onclick: goto }, text, sub ? el('span', { className: 'sub', textContent: sub }) : null),
      el('button', { className: 'mk' + (on ? ' on' : ''), icon: 'mark', title: on ? '저장 해제' : '저장', onclick: mark }));
  }

  function subRows() {
    if (!cues.length) return empty('자막을 찾고 있습니다. 10초 넘게 나오지 않으면 넷플릭스의 음성 및 자막 메뉴에서 영어 자막을 켜 주세요. 화면에 나오는 자막을 읽어서 표시합니다.');
    return cues.map((c, i) => {
      const r = row(c.text, cfg.showTranslation && !cfg.blurTranslation ? trans[i] : '', saved.has(phraseId(c)), () => go(i), () => toggleSave(i));
      if (i && c.start - cues[i - 1].end > 1.5) r.classList.add('gap-before');
      return r;
    });
  }

  function wordRows() {
    const stats = C.wordStats(cues);
    if (!stats.length) return empty('자막을 불러오면 이 영상에 나오는 단어를 많이 나온 순서로 보여 줍니다.');
    return stats.slice(0, 500).map((w) => {
      const e = saved.get('word-' + w.word);
      const r = row(w.word, e?.translation, !!e, () => go(w.cue), async () => {
        if (e) return toggleWord(w.word);
        const d = await ask({ type: 'translate', text: w.word, dict: true, from: cfg.primaryLang, to: cfg.secondaryLang }).catch((x) => toast(x.message));
        if (d) toggleWord(w.word, d.dict.map((x) => `(${POS[x.pos] || x.pos}) ${x.words.join(', ')}`).join(' / ') || d.text, cues[w.cue]);
      });
      r.querySelector('.go').firstChild.after(el('span', { className: 'count', textContent: `${w.count}회` }));
      return r;
    });
  }

  function savedRows() {
    const mine = [...saved.values()].filter((e) => e.movieId === movieId).sort((a, b) => a.start - b.start);
    if (!mine.length) return empty('이 영상에서 저장한 문구가 없습니다. 자막 옆 책갈피를 누르거나 B 키로 저장하세요.');
    return mine.map((e) => row(e.text, e.translation, true, () => seek(e.start + 0.01), () => commit(e.id, () => e, e.kind === 'word' ? '단어' : '문구')));
  }

  function settingRows() {
    const check = (key, name) => el('label', {}, name, el('input', { type: 'checkbox', checked: cfg[key], onchange: (e) => set({ [key]: e.target.checked }) }));
    const num = (key, name, min, max, step) => el('label', {}, name, el('input', {
      type: 'number', min, max, step, value: cfg[key],
      onchange: (e) => set({ [key]: Math.min(max, Math.max(min, Number(e.target.value) || 0)) }),
    }));
    const lang = (which, name) => {
      const options = tracks.filter((t) => !t.forced);
      const cur = pick(which);
      return el('label', {}, name, el('select', {
        disabled: !options.length,
        onchange: (e) => {
          const t = options.find((x) => x.id === e.target.value);
          if (!t) return;
          mtCache.clear();
          set({ [which + 'Lang']: t.lang, [which + 'Cc']: t.cc });
          loadTracks();
        },
      }, !cur && el('option', { textContent: options.length ? '이 영상에 없음' : '불러오는 중' }),
      ...options.map((t) => el('option', { value: t.id, textContent: t.label + (t.cc && !/CC/.test(t.label) ? ' (CC)' : ''), selected: t.id === cur?.id }))));
    };
    const help = el('p');
    help.innerHTML = '<kbd>A</kbd> 이전 문장 · <kbd>S</kbd> 다시 듣기 · <kbd>D</kbd> 다음 문장<br><kbd>B</kbd> 문구 저장 · <kbd>Q</kbd> 자동 멈춤 · <kbd>T</kbd> 번역 표시<br><kbd>P</kbd> 패널 · <kbd>[</kbd> <kbd>]</kbd> 재생 속도';
    return [el('div', { className: 'form' },
      lang('primary', '학습할 자막'), lang('secondary', '번역 자막'),
      check('showTranslation', '번역 표시'), check('blurTranslation', '번역 가리기 (올리면 보임)'),
      check('machineTranslate', '번역 자막이 없으면 기계번역'), check('hoverPause', '자막에 마우스를 올리면 멈춤'),
      num('fontSize', '글자 크기', 16, 60, 2), num('bottom', '자막 높이 (%)', 2, 70, 2), num('offset', '자막 시간 조절 (초)', -600, 600, 0.1), help)];
  }

  function markRow() {
    if (panel.hidden || tab !== 'subs') return;
    list.querySelector('.now')?.classList.remove('now');
    const r = cues.length ? list.children[shown] : null;
    if (!r) return;
    r.classList.add('now');
    if (Date.now() - lastScroll > 4000) list.scrollTop = r.offsetTop - list.offsetTop - list.clientHeight / 2 + r.clientHeight / 2;
  }

  // ───────── 반복 확인 ─────────
  function tick() {
    const v = video();
    if (!movieId || !cfg.enabled || !v) return;
    // 영상이나 설정이 바뀔 때만 적용해서 넷플릭스 자체 속도 메뉴와 부딪치지 않게 한다
    const want = `${movieId}:${cfg.speed}`;
    if (speedSet !== want && v.readyState > 0) { speedSet = want; v.playbackRate = cfg.speed; }
    const t = now();
    if (nav && (Date.now() > nav.until || Math.abs(t - nav.time) < 0.7)) nav = null;
    if (holding) {
      if (v.paused && Math.abs(t - cues[shown]?.end) < 1) return;
      holding = false;
    }
    if (mode !== 'track') return show(readLive());

    const i = nav ? shown : C.activeIndex(cues, t);
    const end = cues[shown]?.end;
    if (cfg.autoPause && !nav && !v.paused && shown >= 0 && shown !== pausedAt && t >= end - 0.12 && t < end + 0.6) {
      pausedAt = shown; holding = true;
      v.pause();
      return;
    }
    if (i !== shown && i !== pausedAt) pausedAt = -1;
    show(i);
  }

  function readTitle() {
    const n = document.querySelector('[data-uia="video-title"]');
    if (!n || !movieId) return;
    const parts = n.children.length ? [...n.children].map((c) => c.textContent.trim()) : [n.textContent.trim()];
    const title = parts.filter(Boolean).join(' ');
    if (!title || titles.get(movieId) === title) return;
    titles.set(movieId, title);
    const fix = [...saved.values()].filter((e) => e.movieId === movieId && !e.title).map((e) => ({ ...e, title }));
    if (fix.length) Store.put(...fix).catch(() => {});
  }

  function layout() {
    const id = location.pathname.match(/\/watch\/(\d+)/)?.[1] || null;
    if (id !== movieId) enter(id);
    const parent = document.fullscreenElement || document.body;
    if (!parent) return;
    if (!id) { host.remove(); return; }
    if (host.parentNode !== parent) parent.append(host);
    readTitle();
    // 켜기/끄기 버튼은 넷플릭스 음량 버튼 옆에 맞추고, 못 찾으면 왼쪽 위에 둔다
    const vol = document.querySelector('[data-uia^="control-volume"]')?.getBoundingClientRect();
    const near = vol && vol.width > 0;
    pill.hidden = !near && Date.now() - lastMouse > 3000;
    pill.style.left = (near ? vol.right + 22 : 90) + 'px';
    pill.style.top = (near ? vol.top + vol.height / 2 - 20 : 24) + 'px';
    const room = near && vol.top > innerHeight / 2 ? innerHeight - vol.top + 56 : 0;
    subs.style.bottom = Math.max(innerHeight * cfg.bottom / 100, room) + 'px';
  }

  window.addEventListener('mousemove', () => { lastMouse = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('fullscreenchange', () => layout());

  async function reload({ settings, entries }) {
    if (settings) cfg = await Store.settings();
    if (entries) saved = new Map((await Store.entries()).map((e) => [e.id, e]));
    applySettings();
  }

  (async () => {
    await reload({ settings: true, entries: true });
    Store.onChange((c) => reload(c).catch(() => {}));
    const a = setInterval(() => { if (chrome.runtime?.id) return tick(); clearInterval(a); toast('자막노트가 업데이트됐습니다. 페이지를 새로고침해 주세요.'); }, 60);
    setInterval(layout, 250);
  })();
})();
