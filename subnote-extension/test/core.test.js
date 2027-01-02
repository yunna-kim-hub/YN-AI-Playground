const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/core.js');
const C = globalThis.SubNoteCore;

test('WebVTT: 태그·특수문자 정리, 동시 줄 병합, 빈 자막 제거', () => {
  const cues = C.parseSubtitle(`WEBVTT\r\n\r\nNOTE x\r\n\r\n1\r\n00:00:01.000 --> 00:00:02.500 position:50%\r\n<c.white>&lrm;Tom &amp; I</c>\r\n\r\n2\r\n00:00:01.000 --> 00:00:03.000\r\n- <i>Hi.</i>\r\n\r\n01:00:05.000 --> 01:00:06.000\r\n&nbsp;`);
  assert.deepEqual(cues, [{ start: 1, end: 3, text: 'Tom & I\n- Hi.' }]);
});

test('TTML: 틱 단위 시간과 줄바꿈', () => {
  const cues = C.parseSubtitle('<?xml?><tt ttp:tickRate="10000000"><p begin="10000000t" end="25000000t" xml:id="a"><span>One</span><br/>two</p></tt>');
  assert.deepEqual(cues, [{ start: 1, end: 2.5, text: 'One\ntwo' }]);
});

test('현재 자막 찾기: 경계, 공백, 겹침', () => {
  const cues = [{ start: 1, end: 5 }, { start: 2, end: 3 }, { start: 8, end: 9 }];
  assert.deepEqual([0, 1, 2.5, 4, 6, 8, 9].map((t) => C.activeIndex(cues, t)), [-1, 0, 1, 0, -1, 2, -1]);
});

test('번역 맞추기: 1:1, 1:2, 2:1, 없음', () => {
  const p = [[0, 2], [2, 4], [4, 5], [5, 6], [9, 10]].map(([start, end]) => ({ start, end }));
  const s = [[0.1, 2, '가'], [2, 3, '나'], [3, 4, '다'], [4, 6, '라']].map(([start, end, text]) => ({ start, end, text }));
  assert.deepEqual(C.alignTranslations(p, s), ['가', '나\n다', '라', '라', '']);
});

test('자막 트랙 고르기: 강제 자막 제외, CC 선호, 지역 코드', () => {
  const t = [{ id: 1, lang: 'en', forced: true, cc: false }, { id: 2, lang: 'en-GB', cc: true }, { id: 3, lang: 'en', cc: false }];
  assert.equal(C.pickTrack(t, 'en').id, 3);
  assert.equal(C.pickTrack(t, 'en', true).id, 2);
  assert.equal(C.pickTrack(t, 'ko'), null);
});

test('단어 나누기는 원문을 보존', () => {
  const s = "- Don’t you well-known?\nOK!";
  const t = C.tokenize(s);
  assert.equal(t.map((x) => x.text).join(''), s);
  assert.deepEqual(t.filter((x) => x.word).map((x) => x.word), ["don't", 'you', 'well-known', 'ok']);
});

test('내보내기: 엑셀 수식 방지, 따옴표, Anki HTML', () => {
  const e = { kind: 'phrase', text: '- "Go" <now>\n- OK', translation: '=1+1', title: 'T', movieId: '7', start: 65.9, savedAt: 0 };
  const row = C.toCsv([e]).split('\r\n')[1];
  assert.match(row, /"– ""Go"" <now> - OK","'=1\+1"/);
  assert.match(row, /watch\/7\?t=65/);
  assert.match(C.toAnki([e]), /- &quot;Go&quot; &lt;now&gt;<br>- OK\t/);
});

test('백업 읽기: 잘못된 항목은 거르고 형식을 맞춘다', () => {
  const r = C.readBackup(JSON.stringify({ entries: [{ id: 'a', kind: 'phrase', text: 'x', movieId: '1"><b>' }, { id: 'b', kind: 'zzz', text: 'x' }, null] }));
  assert.equal(r.length, 1);
  assert.equal(r[0].movieId, '1');
  assert.throws(() => C.readBackup('{}'));
});

test('번역 응답 해석 (실제 응답 형식)', () => {
  const r = C.parseTranslation([[['그럴듯한', 'plausible', null, null, 2], [null, null, 'x', 'ˈplôzəb(ə)l']], [['adjective', ['그럴듯한'], []]], 'en', null, null, null, 1, [], [], null, null, null, [['adjective', [['seeming reasonable.', 'id']], 'plausible', 3]]]);
  assert.deepEqual(r, { text: '그럴듯한', ipa: 'ˈplôzəb(ə)l', dict: [{ pos: 'adjective', words: ['그럴듯한'] }], defs: [{ pos: 'adjective', def: 'seeming reasonable.', ex: '' }] });
});
