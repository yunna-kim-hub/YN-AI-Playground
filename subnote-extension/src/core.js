// 브라우저 API에 의존하지 않는 순수 함수 모음 (test/core.test.js에서 검사)
(() => {
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '', rlm: '' };

  function cleanText(s) {
    return s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
        if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
        const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
      })
      .replace(/[\u200b\u200e\u200f\u202a-\u202e\ufeff]/g, '')
      .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  }

  function clock(s) {
    return s.trim().replace(',', '.').split(':').reduce((acc, p) => acc * 60 + parseFloat(p), 0);
  }

  function parseVtt(src) {
    const cues = [];
    for (const block of src.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
      const lines = block.split('\n');
      const i = lines.findIndex((l) => l.includes('-->'));
      if (i < 0) continue;
      const m = lines[i].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/);
      if (m) cues.push({ start: clock(m[1]), end: clock(m[2]), text: cleanText(lines.slice(i + 1).join('\n')) });
    }
    return cues;
  }

  function parseTtml(src) {
    const rate = Number(src.match(/tickRate="(\d+)"/)?.[1] || 10000000);
    const fps = Number(src.match(/frameRate="(\d+)"/)?.[1] || 30);
    const time = (v) => {
      if (/^\d+t$/.test(v)) return parseInt(v, 10) / rate;
      if (/^[\d.]+s$/.test(v)) return parseFloat(v);
      if (/^[\d.]+ms$/.test(v)) return parseFloat(v) / 1000;
      const p = v.split(':');
      return p.length === 4 ? clock(p.slice(0, 3).join(':')) + Number(p[3]) / fps : clock(v);
    };
    const cues = [];
    for (const m of src.matchAll(/<(?:\w+:)?p\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?p>/g)) {
      const b = m[1].match(/\bbegin="([^"]+)"/)?.[1];
      const e = m[1].match(/\bend="([^"]+)"/)?.[1];
      const body = m[2].replace(/\s*\n\s*/g, ' ').replace(/<(?:\w+:)?br\s*\/?>/g, '\n');
      if (b && e) cues.push({ start: time(b), end: time(e), text: cleanText(body) });
    }
    return cues;
  }

  // 같은 순간에 뜨는 줄은 한 문구로 합치고, 시간순으로 정리
  function normalizeCues(cues) {
    const out = [];
    const sorted = cues
      .filter((c) => c.text && Number.isFinite(c.start) && c.end > c.start)
      .sort((a, b) => a.start - b.start);
    for (const c of sorted) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.start - c.start) < 0.05) {
        if (!last.text.split('\n').includes(c.text)) last.text += '\n' + c.text;
        last.end = Math.max(last.end, c.end);
      } else out.push({ ...c });
    }
    return out;
  }

  function parseSubtitle(src) {
    return normalizeCues(/^\uFEFF?\s*WEBVTT/.test(src) ? parseVtt(src) : parseTtml(src));
  }

  // 시각 t 이전에 시작한 마지막 자막의 번호 (없으면 -1)
  function lastStarted(cues, t) {
    let lo = 0, hi = cues.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= t) lo = mid + 1; else hi = mid;
    }
    return lo - 1;
  }

  function activeIndex(cues, t) {
    const last = lastStarted(cues, t);
    for (let i = last; i >= 0 && i > last - 4; i--) if (t < cues[i].end) return i;
    return -1;
  }

  // 영어 자막 각각에 시간이 겹치는 한국어 자막을 붙인다
  function alignTranslations(primary, secondary) {
    let from = 0;
    return primary.map((p) => {
      while (from < secondary.length && secondary[from].end <= p.start) from++;
      const hit = [];
      let best = null, bestOv = 0.15;
      for (let j = from; j < secondary.length && secondary[j].start < p.end; j++) {
        const s = secondary[j];
        const ov = Math.min(p.end, s.end) - Math.max(p.start, s.start);
        if (ov >= 0.5 * Math.min(p.end - p.start, s.end - s.start)) hit.push(s.text);
        if (ov > bestOv) { best = s.text; bestOv = ov; }
      }
      return hit.length ? hit.join('\n') : best || '';
    });
  }

  function pickTrack(tracks, lang, cc = false) {
    const ok = tracks.filter((t) => !t.forced && (t.lang === lang || t.lang.startsWith(lang + '-')));
    return ok.find((t) => t.cc === cc) || ok[0] || null;
  }

  function tokenize(text) {
    const out = [];
    let pos = 0;
    for (const m of text.matchAll(/[A-Za-z\u00c0-\u024f]+(?:['’-][A-Za-z\u00c0-\u024f]+)*/g)) {
      if (m.index > pos) out.push({ text: text.slice(pos, m.index) });
      out.push({ text: m[0], word: m[0].replace(/’/g, "'").toLowerCase() });
      pos = m.index + m[0].length;
    }
    if (pos < text.length) out.push({ text: text.slice(pos) });
    return out;
  }

  const BASIC = new Set(`a about after again all also am an and another any are as at away back be because been before being
    but by came can can't come could day did didn't do does doesn't doing don't down even every first for from get go going
    gonna good got had has have he he's her here here's hey hi him his how i i'd i'll i'm i've if in into is isn't it it's
    just know let let's like little long look made make man many maybe me mean more much my need never new no not now of off
    oh okay ok old on one only or other our out over people put really right said say see she she's should so some
    something still take tell than thank thanks that that's the their them then there there's these they they're thing
    things think this those time to too two uh um up us very wait want was way we we'll we're we've well went were what
    what's when where who why will with won't would yeah yes you you'll you're you've your`.split(/\s+/));

  function wordStats(cues) {
    const map = new Map();
    cues.forEach((c, i) => {
      for (const { word } of tokenize(c.text.replace(/\[[^\]]*\]|\([^)]*\)/g, ' '))) {
        if (!word || word.length < 3 || BASIC.has(word)) continue;
        const e = map.get(word);
        if (e) e.count++; else map.set(word, { word, count: 1, cue: i });
      }
    });
    return [...map.values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const mm = String(Math.floor(s / 60) % 60).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  const oneLine = (s) => String(s ?? '').replace(/\s*\n\s*/g, ' ');

  // 자막은 "-"로 시작하는 경우가 많은데 엑셀이 수식으로 오해하지 않게 바꾼다
  const cell = (v) => {
    let s = oneLine(v).replace(/^\s*-/, '–');
    if (/^\s*[=+@]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };

  const link = (e) => `https://www.netflix.com/watch/${e.movieId}?t=${Math.max(0, Math.floor(e.start || 0))}`;

  function toCsv(entries) {
    const rows = entries.map((e) => [
      e.kind === 'word' ? '단어' : '문구', e.text, e.translation, e.kind === 'word' ? e.context : '', e.note,
      e.title, formatTime(e.start), new Date(e.savedAt).toISOString().slice(0, 10), link(e),
    ]);
    return '\uFEFF' + [['구분', '영어', '뜻', '예문', '메모', '작품', '시간', '저장일', '링크'], ...rows]
      .map((r) => r.map(cell).join(',')).join('\r\n');
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function toAnki(entries) {
    const f = (s) => esc(s).replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
    return '#separator:tab\n#html:true\n' + entries.map((e) => {
      const back = [f(e.translation), f(e.context), f(e.note), `<small>${f(e.title)} ${formatTime(e.start)}</small>`];
      return f(e.text) + '\t' + back.filter(Boolean).join('<br>');
    }).join('\n') + '\n';
  }

  // 백업 파일은 외부 입력이므로 형식을 확인한 항목만 받는다
  function readBackup(json) {
    const data = JSON.parse(json);
    const list = Array.isArray(data) ? data : data?.entries;
    if (!Array.isArray(list)) throw new Error('자막노트 백업 파일이 아닙니다.');
    const str = (v) => (typeof v === 'string' ? v : '');
    const num = (v) => (Number.isFinite(v) ? v : 0);
    return list
      .filter((e) => e && typeof e.id === 'string' && /^(phrase|word)$/.test(e.kind) && str(e.text))
      .map((e) => ({
        id: e.id, kind: e.kind, text: e.text, translation: str(e.translation), context: str(e.context),
        prev: str(e.prev), next: str(e.next), note: str(e.note), title: str(e.title), machine: e.machine === true,
        movieId: str(e.movieId).replace(/\D/g, ''), start: num(e.start), end: num(e.end),
        savedAt: num(e.savedAt) || Date.now(),
      }));
  }

  // 구글 번역 응답 배열 → { text, dict, defs, ipa }
  function parseTranslation(r) {
    const seg = Array.isArray(r?.[0]) ? r[0] : [];
    return {
      text: seg.map((s) => s?.[0] || '').join('').trim(),
      ipa: seg.map((s) => s?.[3]).find((s) => typeof s === 'string') || '',
      dict: (r?.[1] || []).map((d) => ({ pos: d[0] || '', words: (d[1] || []).slice(0, 6) })),
      defs: (r?.[12] || []).map((d) => ({ pos: d[0] || '', def: d[1]?.[0]?.[0] || '', ex: d[1]?.[0]?.[2] || '' })),
    };
  }

  globalThis.SubNoteCore = {
    parseSubtitle, normalizeCues, lastStarted, activeIndex, alignTranslations, pickTrack, tokenize, wordStats,
    formatTime, oneLine, link, toCsv, toAnki, readBackup, parseTranslation,
  };
})();
