(() => {
  const C = globalThis.SubNoteCore;
  const Store = globalThis.SubNoteStore;
  const $ = (id) => document.getElementById(id);
  let all = [];

  function el(tag, props = {}, ...kids) {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids.filter(Boolean));
    return n;
  }

  function filtered() {
    const q = $('q').value.trim().toLowerCase();
    return all.filter((e) => (!$('kind').value || e.kind === $('kind').value)
      && (!$('title').value || e.title === $('title').value)
      && (!q || [e.text, e.translation, e.note, e.context].some((s) => (s || '').toLowerCase().includes(q))));
  }

  function notify(text, undo) {
    $('undo').hidden = false;
    $('undo').firstElementChild.textContent = text;
    const b = $('undo').lastElementChild;
    b.hidden = !undo;
    b.onclick = () => { $('undo').hidden = true; undo(); };
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { $('undo').hidden = true; }, 6000);
  }

  async function saveNote(id, note) {
    const e = all.find((x) => x.id === id);
    if (!e || e.note === note) return;
    e.note = note;
    await Store.put(e);
  }

  function card(e) {
    const ctx = e.kind === 'word' ? e.context : '';
    return el('article', {},
      e.prev && el('div', { className: 'ctx', lang: 'en', textContent: C.oneLine(e.prev) }),
      el('div', { className: 'en', lang: 'en', textContent: e.text }),
      e.translation && el('div', { className: 'ko', textContent: e.translation }),
      e.next && el('div', { className: 'ctx', lang: 'en', textContent: C.oneLine(e.next) }),
      ctx && el('div', { className: 'ctx', lang: 'en', textContent: ctx }),
      el('textarea', { className: 'note', rows: 1, placeholder: '메모', value: e.note || '', ariaLabel: '메모', onchange: (ev) => saveNote(e.id, ev.target.value) }),
      el('div', { className: 'meta' },
        el('span', { textContent: `${e.title || '작품명 없음'} · ${C.formatTime(e.start)}` }),
        el('span', { textContent: new Date(e.savedAt).toLocaleDateString('ko-KR') }),
        e.machine && e.kind === 'phrase' && el('span', { textContent: '기계번역' }),
        el('span', { className: 'gap' }),
        el('button', { textContent: '발음 듣기', onclick: () => {
          speechSynthesis.cancel();
          speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(C.oneLine(e.text)), { lang: 'en-US' }));
        } }),
        e.movieId && el('a', { href: C.link(e), target: '_blank', rel: 'noreferrer', textContent: '이 장면 보기' }),
        el('button', { textContent: '삭제', onclick: async () => { await Store.remove(e.id); notify('삭제했습니다', () => Store.put(e)); } })));
  }

  function render() {
    const shown = filtered();
    $('count').textContent = `${shown.length}개`;
    $('list').classList.toggle('hide', $('hide').checked);
    $('list').replaceChildren(...(shown.length ? shown.map(card) : [el('p', { className: 'empty',
      textContent: all.length ? '조건에 맞는 항목이 없습니다.' : '아직 저장한 문구가 없습니다. 넷플릭스를 보다가 자막 옆 책갈피를 누르거나 B 키를 누르세요.' })]));
  }

  async function load() {
    all = await Store.entries();
    const cur = $('title').value;
    const names = [...new Set(all.map((e) => e.title).filter(Boolean))].sort();
    $('title').replaceChildren(el('option', { value: '', textContent: '모든 작품' }), ...names.map((t) => el('option', { value: t, textContent: t })));
    $('title').value = names.includes(cur) ? cur : '';
    render();
  }

  function download(name, text, type) {
    const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const d = new Date();
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('');

  $('csv').onclick = () => download(`자막노트_${day}.csv`, C.toCsv(filtered()), 'text/csv');
  $('anki').onclick = () => download(`자막노트_Anki_${day}.txt`, C.toAnki(filtered()), 'text/plain');
  $('backup').onclick = () => download(`자막노트_백업_${day}.json`, JSON.stringify({ entries: all }, null, 1), 'application/json');
  $('restore').onclick = () => $('file').click();
  $('file').onchange = async () => {
    try {
      const have = new Set(all.map((e) => e.id));
      const fresh = C.readBackup(await $('file').files[0].text()).filter((e) => !have.has(e.id));
      await Store.put(...fresh);
      notify(`${fresh.length}개를 불러왔습니다. 이미 있는 항목은 그대로 두었습니다.`);
    } catch (e) { notify(`불러오지 못했습니다. ${e.message}`); }
    $('file').value = '';
  };
  for (const id of ['q', 'kind', 'title', 'hide']) $(id).oninput = render;
  // 메모를 쓰는 중에는 다시 그리지 않는다
  Store.onChange((c) => { if (c.entries && !document.activeElement?.classList.contains('note')) load(); });
  load();
})();
