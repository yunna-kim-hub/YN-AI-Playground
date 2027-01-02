// 가짜 넷플릭스 서버로 확장 프로그램 전체를 확인한다: node test/e2e.js [스크린샷 폴더]
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const EXT = path.join(__dirname, '..');
const OUT = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'subnote-'));

const EN = [[1, 3, 'Did you water the plants?'], [3, 5, 'No, not yet.'], [8, 11, "- I'll figure it out.\n- That sounds plausible."], [12, 15, 'The plants look thirsty.'], [16, 20, 'Plants never complain.']];
const KO = [[1, 3, '화분에 물 줬어?'], [3, 5, '아니, 아직.'], [8, 11, '- 내가 알아서 할게.\n- 그럴듯하네.'], [12, 15, '화분이 목말라 보여.']];
const ts = (s) => `00:00:${String(s).padStart(2, '0')}.000`;
const vtt = (c) => 'WEBVTT\n\n' + c.map(([a, b, t]) => `${ts(a)} --> ${ts(b)}\n<c.w>${t}</c>`).join('\n\n');

const PAGE = `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#000;color:#fff}.watch-video{position:fixed;inset:0;width:100%;background:linear-gradient(#274,#123)}
.ctl{position:absolute;bottom:20px;left:30px;right:30px;display:flex;gap:30px;height:44px}.ctl button{width:44px}</style>
<div class=watch-video><video></video><div class=player-timedtext></div><div class=ctl><button>▶</button><button data-uia="control-volume-high">♪</button><div data-uia="video-title"><h4>정원 이야기</h4><span>1화</span><span>물 주기</span></div></div></div>
<script>
const sr=8000,n=sr*40,b=new DataView(new ArrayBuffer(44+n));const w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt()));
w(0,'RIFF');b.setUint32(4,36+n,true);w(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,sr,true);b.setUint32(28,sr,true);b.setUint16(32,1,true);b.setUint16(34,8,true);w(36,'data');b.setUint32(40,n,true);for(let i=0;i<n;i++)b.setUint8(44+i,128);
const v=document.querySelector('video');v.src=URL.createObjectURL(new Blob([b],{type:'audio/wav'}));v.muted=true;
window.pageClicks=0;document.addEventListener('click',()=>pageClicks++);window.pageKeys=[];document.addEventListener('keydown',e=>pageKeys.push(e.code));
const id=location.pathname.split('/').pop();
window.sent=JSON.parse(JSON.stringify({url:'/manifest',params:{profiles:['dfxp-ls-sdh'],showAllSubDubTracks:false}}));
const tr=(lang,label,file,extra={})=>({new_track_id:'T:'+lang+(extra.isForcedNarrative?'f':''),language:lang,languageDescription:label,rawTrackType:'subtitles',ttDownloadables:file?{'webvtt-lssdh-ios8':{urls:[{url:'https://x.oca.nflxvideo.net/'+file}]}}:{},...extra});
const manifest=(tracks)=>JSON.parse(JSON.stringify({result:{movieId:+id,timedtexttracks:tracks}}));
const list=[{trackId:'T:en',bcp47:'en',rawTrackType:'subtitles'},{trackId:'T:ko',bcp47:'ko',rawTrackType:'subtitles'}];let cur=list[0];window.switched=[];
const api={seek:ms=>{v.currentTime=ms/1000},getTimedTextTrackList:()=>list,getTimedTextTrack:()=>cur,setTimedTextTrack:async t=>{cur=t;switched.push(t.trackId);if(t.trackId==='T:ko')setTimeout(()=>manifest([tr('ko','한국어','ko.vtt')]),200)}};
window.netflix={appContext:{state:{playerApp:{getAPI:()=>({videoPlayer:{getAllPlayerSessionIds:()=>['watch-1'],getVideoPlayerBySessionId:()=>api}})}}}};
// 111: 한국어 주소가 비어 있음(지연 로딩) / 222: 자막 목록 없음(실시간) / 333: 영어만
if(id==='111')setTimeout(()=>manifest([{isNoneTrack:true},tr('en','English','bad.vtt',{isForcedNarrative:true}),tr('en','English','en.vtt'),tr('ko','한국어',null)]),100);
if(id==='333')setTimeout(()=>manifest([tr('en','English','en.vtt')]),100);
if(id==='222')setInterval(()=>{const t=v.currentTime,h=t>1&&t<3?'Live<br>line one':t>=3&&t<5?'Second line':'';const d=document.querySelector('.player-timedtext');const x=h?'<div class=player-timedtext-text-container><span>'+h+'</span></div>':'';if(d.dataset.x!==x){d.dataset.x=x;d.innerHTML=x}},50);
</script>`;

const mtCalls = [];
const DICT = [[['그럴듯한', 'plausible'], [null, null, null, 'ˈplôzəb(ə)l']], [['adjective', ['그럴듯한', '타당한 것 같은']]], 'en', null, null, null, 1, [], [], null, null, null, [['adjective', [['seeming reasonable or probable.', 'x']]]]];

function serve() {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', `${tmp}/k`, '-out', `${tmp}/c`], { stdio: 'ignore' });
  const s = https.createServer({ key: fs.readFileSync(`${tmp}/k`), cert: fs.readFileSync(`${tmp}/c`) }, (q, r) => {
    const u = new URL(q.url, 'https://' + q.headers.host);
    if (u.hostname === 'translate.googleapis.com') {
      const text = u.searchParams.get('q');
      mtCalls.push(text);
      r.setHeader('content-type', 'application/json');
      return r.end(JSON.stringify(u.searchParams.has('dt') && u.searchParams.getAll('dt').includes('bd') ? DICT : [[['[기계] ' + text, text]]]));
    }
    if (u.pathname === '/en.vtt') return r.end(vtt(EN));
    if (u.pathname === '/ko.vtt') return r.end(vtt(KO));
    r.setHeader('content-type', 'text/html');
    r.end(PAGE);
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s)));
}

(async () => {
  const srv = await serve();
  const to = '127.0.0.1:' + srv.address().port;
  const ctx = await chromium.launchPersistentContext(`${tmp}/profile`, {
    channel: 'chromium', headless: true, viewport: { width: 1440, height: 800 }, acceptDownloads: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--ignore-certificate-errors', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required',
      `--host-resolver-rules=MAP www.netflix.com:443 ${to}, MAP *.nflxvideo.net:443 ${to}, MAP translate.googleapis.com:443 ${to}`],
  });
  const errors = [];
  const step = async (name, fn) => { await fn(); console.log('ok -', name); };
  try {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    const t = () => p.evaluate(() => document.querySelector('video').currentTime);
    const paused = () => p.evaluate(() => document.querySelector('video').paused);
    const at = (s, play = false) => p.evaluate(([s, play]) => { const v = document.querySelector('video'); v.currentTime = s; if (play) v.play(); else v.pause(); }, [s, play]);
    const until = async (fn, msg) => { for (let i = 0; i < 80; i++) { if (await fn()) return; await p.waitForTimeout(100); } assert.fail('시간 초과: ' + msg); };
    const text = (s) => p.locator(s).innerText();
    const shot = (n) => OUT && p.screenshot({ path: path.join(OUT, n) });

    await p.goto('https://www.netflix.com/watch/111');
    await step('한영 동시 자막 (한국어 주소는 지연 로딩)', async () => {
      await at(3.5);
      await until(async () => (await p.locator('.ko').isVisible()) && (await text('.ko')) === '아니, 아직.', '한국어 자막');
      assert.equal(await text('.en'), 'No, not yet.');
      assert.deepEqual(await p.evaluate(() => window.switched), ['T:ko', 'T:en']); // 원래 자막으로 복귀
      assert.deepEqual(await p.evaluate(() => sent.params), { profiles: ['dfxp-ls-sdh', 'webvtt-lssdh-ios8'], showAllSubDubTracks: true });
      assert.equal(mtCalls.length, 0);
    });
    await step('책갈피로 문구 저장, 넷플릭스로 클릭이 새지 않음', async () => {
      await p.locator('.save').hover();
      await shot('1-overlay.png');
      await p.locator('.save').click();
      await p.locator('.box.saved').waitFor();
      assert.equal(await p.evaluate(() => pageClicks), 0);
    });
    await step('B 키로 해제 후 다시 저장', async () => {
      await p.keyboard.press('b');
      await p.locator('.box:not(.saved)').waitFor();
      await p.keyboard.press('b');
      await p.locator('.box.saved').waitFor();
      assert.deepEqual(await p.evaluate(() => pageKeys), []);
    });
    await step('단어 사전과 단어 저장', async () => {
      await at(9);
      await p.locator('.w', { hasText: 'plausible' }).click();
      await p.locator('.pop .pos').first().waitFor();
      assert.match(await text('.pop'), /그럴듯한, 타당한 것 같은/);
      await p.locator('.pop .primary').click();
      await p.locator('.w.known', { hasText: 'plausible' }).waitFor();
      await shot('2-dictionary.png');
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('.pop').isVisible(), false);
    });
    await step('이전·다음·다시 듣기, 목록에서 이동', async () => {
      await p.mouse.move(300, 200);
      await at(3.5);
      await p.waitForTimeout(150);
      await p.keyboard.press('d');
      await until(async () => (await t()) >= 8 && (await t()) < 11, '다음');
      await p.keyboard.press('a');
      await until(async () => (await t()) >= 3 && (await t()) < 5, '이전');
      await p.locator('.row .go').nth(3).click();
      await until(async () => (await t()) >= 12 && (await text('.en')) === 'The plants look thirsty.', '목록 이동');
      await p.locator('.row.now', { hasText: 'thirsty' }).waitFor();
    });
    await step('자동 멈춤: 문장 끝에서 멈추고, 재생하면 다음 문장 끝에서 다시 멈춤', async () => {
      await p.keyboard.press('q');
      await at(1.8, true);
      await until(paused, '첫 멈춤');
      assert.ok(Math.abs(await t() - 3) < 0.35, String(await t()));
      assert.equal(await text('.en'), 'Did you water the plants?');
      await p.waitForTimeout(300);
      await p.evaluate(() => document.querySelector('video').play());
      await p.waitForTimeout(700);
      assert.equal(await paused(), false);
      await until(paused, '둘째 멈춤');
      assert.ok(Math.abs(await t() - 5) < 0.35);
      await p.keyboard.press('s');
      await until(async () => (await t()) < 4.5 && !(await paused()), '다시 듣기');
      await p.keyboard.press('q');
    });
    await step('마우스를 올리면 멈추고 떼면 재생', async () => {
      await at(12.3, true);
      await until(async () => (await text('.en')).includes('thirsty'), '자막');
      const b = await p.locator('.box').boundingBox();
      await p.mouse.move(b.x + 70, b.y + 20, { steps: 3 });
      await until(paused, '멈춤');
      await p.mouse.move(300, 200);
      await until(async () => !(await paused()), '재생');
    });
    await step('번역이 비면 기계번역', async () => {
      await at(17);
      await until(async () => (await p.locator('.ko').isVisible()) && (await text('.ko')).includes('[기계] Plants never'), '기계번역');
    });
    await step('단어·저장됨·설정 탭', async () => {
      await p.locator('.tab', { hasText: '단어' }).click();
      assert.match(await p.locator('.row').first().innerText(), /plants\s*3회/);
      await p.locator('.tab', { hasText: '저장됨' }).click();
      assert.equal(await p.locator('.row').count(), 2);
      await p.locator('.head .ico').first().click();
      await shot('3-settings.png');
      await p.locator('label', { hasText: '번역 가리기' }).locator('input').check();
      await p.locator('.ko.blur').waitFor();
      await p.locator('label', { hasText: '번역 가리기' }).locator('input').uncheck();
    });
    await step('넷플릭스 자체 속도 변경을 덮어쓰지 않음', async () => {
      await p.evaluate(() => { document.querySelector('video').playbackRate = 1.25; });
      await p.waitForTimeout(250);
      assert.equal(await p.evaluate(() => document.querySelector('video').playbackRate), 1.25);
    });
    await step('끄면 기본 화면으로 돌아가고 설정이 유지됨', async () => {
      await p.locator('.power').click();
      assert.equal(await p.locator('.box').isVisible(), false);
      assert.equal(await p.evaluate(() => document.documentElement.className), '');
      await p.reload();
      await p.locator('.power', { hasText: '꺼짐' }).waitFor();
      await p.locator('.power').click();
      await p.locator('.panel').waitFor();
    });
    await step('자막 파일이 없으면 실시간으로 읽고 저장', async () => {
      await p.goto('https://www.netflix.com/watch/222');
      await at(1.2, true);
      await until(async () => (await p.locator('.en').isVisible()) && (await text('.en')) === 'Live\nline one', '실시간');
      await p.keyboard.press('b');
      await p.locator('.box.saved').waitFor();
      await until(async () => (await text('.en')) === 'Second line', '둘째 줄');
      assert.equal(await p.locator('.row').count(), 2);
    });
    await step('전체 화면에서도 표시', async () => {
      await p.goto('https://www.netflix.com/watch/333');
      await p.evaluate(() => { document.querySelector('button').onclick = () => document.querySelector('.watch-video').requestFullscreen(); });
      await p.locator('button', { hasText: '▶' }).click();
      await at(3.5);
      await until(() => p.evaluate(() => document.fullscreenElement?.contains(document.querySelector('subnote-root'))), '전체 화면');
      await until(() => p.locator('.box').isVisible(), '자막');
    });

    const [sw] = ctx.serviceWorkers();
    const lib = await ctx.newPage();
    lib.on('pageerror', (e) => errors.push(e.message));
    await lib.goto(`chrome-extension://${new URL(sw.url()).host}/src/library.html`);
    await step('문구장: 내용, 검색, 메모, 삭제와 되돌리기', async () => {
      await lib.locator('article').nth(2).waitFor();
      const c = lib.locator('article', { hasText: 'No, not yet.' });
      assert.match(await c.innerText(), /아니, 아직\.[\s\S]*정원 이야기 1화 물 주기 · 00:03/);
      assert.match(await lib.locator('article', { hasText: 'line one' }).innerText(), /\[기계\] Live line one/);
      assert.equal(await c.locator('a').getAttribute('href'), 'https://www.netflix.com/watch/111?t=3');
      await c.locator('textarea').fill('자주 쓰는 대답');
      await lib.locator('#q').fill('plausible');
      await lib.waitForTimeout(200);
      assert.equal(await lib.locator('article').count(), 1);
      await lib.locator('#q').fill('');
      await c.getByText('삭제').click();
      await lib.locator('#undo button').click();
      await c.waitFor();
      await lib.reload();
      assert.equal(await c.locator('textarea').inputValue(), '자주 쓰는 대답');
      if (OUT) await lib.screenshot({ path: path.join(OUT, '4-library.png') });
    });
    await step('내보내기와 백업 복원', async () => {
      const get = async (id) => { const [d] = await Promise.all([lib.waitForEvent('download'), lib.locator(id).click()]); return d.path(); };
      const csv = fs.readFileSync(await get('#csv'), 'utf8');
      assert.ok(csv.startsWith('\uFEFF') && csv.includes('"No, not yet.","아니, 아직."') && csv.includes('자주 쓰는 대답'));
      assert.ok(fs.readFileSync(await get('#anki'), 'utf8').includes('No, not yet.\t아니, 아직.'));
      const backup = await get('#backup');
      await lib.evaluate(() => chrome.storage.local.clear());
      await lib.locator('.empty').waitFor();
      await lib.locator('#file').setInputFiles(backup);
      await lib.locator('article').nth(2).waitFor();
    });
    assert.deepEqual(errors, []);
    console.log('모두 통과');
  } finally {
    await ctx.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
