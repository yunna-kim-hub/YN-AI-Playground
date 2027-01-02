// 넷플릭스 페이지 안에서 실행된다. 플레이어가 받는 자막 목록을 읽고, 이동(seek)을 플레이어에 전달한다.
// 영상이나 DRM에는 관여하지 않는다. 비공개 구조에 의존하므로 넷플릭스가 바뀌면 이 파일을 먼저 확인할 것.
(() => {
  const FORMATS = ['webvtt-lssdh-ios8', 'dfxp-ls-sdh', 'simplesdh', 'imsc1.1'];
  const parse = JSON.parse;
  const stringify = JSON.stringify;
  const store = new Map(); // movieId -> Map(trackId -> track)

  const send = (type, data) => window.postMessage({ subnote: 'page', type, ...data }, location.origin);
  const currentId = () => location.pathname.match(/\/watch\/(\d+)/)?.[1] || null;

  function trackUrl(t) {
    const files = t.ttDownloadables || t.downloadables || {};
    for (const f of FORMATS) {
      const d = files[f];
      const list = d?.urls || d?.downloadUrls;
      const first = list && Object.values(list)[0];
      const url = typeof first === 'string' ? first : first?.url;
      if (url) return url;
    }
    return null;
  }

  const tracksMsg = (id) => send('tracks', { movieId: id, tracks: [...(store.get(id)?.values() || [])] });

  function collect(m) {
    const id = String(m.movieId ?? currentId() ?? '');
    if (!id) return;
    const tracks = store.get(id) || new Map();
    store.set(id, tracks);
    for (const t of m.timedtexttracks) {
      if (!t || t.isNoneTrack || !t.language) continue;
      const trackId = String(t.new_track_id || t.trackId || t.id || `${t.language}:${t.rawTrackType}`);
      tracks.set(trackId, {
        id: trackId, lang: t.language, label: t.languageDescription || t.language,
        cc: /closed/i.test(t.rawTrackType || t.trackType || ''), forced: !!t.isForcedNarrative,
        url: trackUrl(t) || tracks.get(trackId)?.url || null,
      });
    }
    tracksMsg(id);
  }

  function inspect(v) {
    if (!v || typeof v !== 'object') return;
    const r = v.result;
    const spots = [v, r];
    if (Array.isArray(v)) spots.push(...v.slice(0, 10), ...v.slice(0, 10).map((x) => x?.result));
    if (r && typeof r === 'object') spots.push(...Object.values(r).slice(0, 20));
    for (const s of spots) if (s && Array.isArray(s.timedtexttracks)) collect(s);
  }

  JSON.parse = function (...args) {
    const v = parse.apply(this, args);
    try { inspect(v); } catch { /* 플레이어 동작을 막지 않는다 */ }
    return v;
  };

  // 글자 자막(WebVTT) 형식도 받겠다고 재생 요청에 추가한다
  JSON.stringify = function (...args) {
    try {
      const v = args[0];
      if (v && typeof v === 'object') {
        for (const x of Array.isArray(v) ? v.slice(0, 10) : [v]) {
          const p = x?.params;
          if (!p || typeof p !== 'object') continue;
          if (Array.isArray(p.profiles) && !p.profiles.includes(FORMATS[0])) p.profiles.push(FORMATS[0]);
          if (p.showAllSubDubTracks === false) p.showAllSubDubTracks = true;
        }
      }
    } catch { /* 원래 요청 그대로 진행 */ }
    return stringify.apply(this, args);
  };

  function player() {
    const vp = window.netflix?.appContext?.state?.playerApp?.getAPI?.()?.videoPlayer;
    const ids = vp?.getAllPlayerSessionIds?.() || [];
    const id = ids.find((s) => String(s).startsWith('watch')) || ids[ids.length - 1];
    return id ? vp.getVideoPlayerBySessionId(id) : null;
  }

  // 주소가 비어 있는 자막은 플레이어가 잠깐 선택하게 해서 주소를 받아 온 뒤 원래대로 돌린다
  let queue = Promise.resolve();
  async function hydrate(movieId, trackId) {
    const want = store.get(movieId)?.get(trackId);
    const p = player();
    if (!want || want.url || !p?.getTimedTextTrackList) return;
    const t = p.getTimedTextTrackList().find((x) => String(x.trackId) === trackId
      || (x.bcp47 === want.lang && /closed/i.test(x.rawTrackType || '') === want.cc && !x.isForcedNarrative));
    if (!t) return;
    const before = p.getTimedTextTrack?.();
    try {
      await p.setTimedTextTrack(t);
      for (let i = 0; i < 50 && !store.get(movieId).get(trackId).url; i++) await new Promise((r) => setTimeout(r, 100));
    } finally {
      if (before && currentId() === movieId) await p.setTimedTextTrack(before);
    }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.subnote !== 'content') return;
    const m = e.data;
    if (m.type === 'tracks') tracksMsg(m.movieId);
    if (m.type === 'hydrate') {
      queue = queue.then(() => hydrate(m.movieId, m.trackId)).catch(() => {})
        .then(() => send('hydrated', { trackId: m.trackId, movieId: m.movieId, url: store.get(m.movieId)?.get(m.trackId)?.url || null }));
    }
    if (m.type === 'seek' && Number.isFinite(m.time)) {
      // video.currentTime을 직접 바꾸면 넷플릭스가 오류를 내므로 플레이어 API를 쓴다
      try { player()?.seek(Math.round(m.time * 1000)); } catch { /* 플레이어 준비 전 */ }
    }
  });
})();
