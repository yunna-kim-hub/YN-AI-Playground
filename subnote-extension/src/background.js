importScripts('core.js');

const SUBTITLE_HOST = /\.(nflxvideo|nflxso)\.net$/;

async function fetchSubtitle(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !SUBTITLE_HOST.test(u.hostname)) throw new Error('허용되지 않은 자막 주소');
  const r = await fetch(u, { credentials: 'omit' });
  if (!r.ok) throw new Error(`자막 요청 실패 (${r.status})`);
  return r.text();
}

async function translate({ text, dict, from = 'en', to = 'ko' }) {
  const q = new URLSearchParams({ client: 'gtx', sl: from, tl: to, dt: 't', q: text });
  if (dict) for (const d of ['bd', 'md', 'rm']) q.append('dt', d);
  const r = await fetch(`https://translate.googleapis.com/translate_a/single?${q}`, { credentials: 'omit' });
  if (!r.ok) throw new Error(`번역 요청 실패 (${r.status})`);
  return SubNoteCore.parseTranslation(await r.json());
}

const openLibrary = () => chrome.tabs.create({ url: chrome.runtime.getURL('src/library.html') });

chrome.action.onClicked.addListener(openLibrary);
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const job = { subtitle: () => fetchSubtitle(msg.url), translate: () => translate(msg), library: openLibrary }[msg?.type];
  if (!job) return false;
  Promise.resolve().then(job).then((data) => reply({ data: data ?? null }), (e) => reply({ error: e.message }));
  return true;
});
