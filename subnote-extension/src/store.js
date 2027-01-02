// 설정과 저장 항목. 항목마다 키를 따로 써서 여러 탭에서 동시에 저장해도 덮어쓰지 않는다.
(() => {
  const DEFAULTS = {
    enabled: true, panel: true, autoPause: false, hoverPause: true, showTranslation: true, blurTranslation: false,
    machineTranslate: true, primaryLang: 'en', primaryCc: false, secondaryLang: 'ko', secondaryCc: false,
    fontSize: 30, bottom: 14, offset: 0, speed: 1,
  };
  const PREFIX = 'entry:';
  const area = chrome.storage.local;

  globalThis.SubNoteStore = {
    DEFAULTS,
    async settings() {
      return { ...DEFAULTS, ...(await area.get('settings')).settings };
    },
    async setSettings(patch) {
      await area.set({ settings: { ...(await area.get('settings')).settings, ...patch } });
    },
    async entries() {
      const all = await area.get(null);
      return Object.keys(all).filter((k) => k.startsWith(PREFIX)).map((k) => all[k]).sort((a, b) => b.savedAt - a.savedAt);
    },
    put: (...list) => area.set(Object.fromEntries(list.map((e) => [PREFIX + e.id, e]))),
    remove: (...ids) => area.remove(ids.map((id) => PREFIX + id)),
    onChange(fn) {
      chrome.storage.onChanged.addListener((ch, where) => {
        if (where !== 'local') return;
        fn({ settings: 'settings' in ch, entries: Object.keys(ch).some((k) => k.startsWith(PREFIX)) });
      });
    },
  };
})();
