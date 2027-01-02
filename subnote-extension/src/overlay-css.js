globalThis.SUBNOTE_CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif; }
[hidden] { display: none !important; }
.root { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; color: #eef6f5;
  --mint: #5eead4; --ink: #0c1f27; --ink2: #14303a; --line: #24454f; --dim: #9bb5b8; }
button, select, input { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; cursor: pointer; }
button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--mint); outline-offset: 2px; }
svg { width: 1em; height: 1em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; display: block; }
.on svg.mark { fill: var(--mint); stroke: var(--mint); }

.pill { position: absolute; display: flex; align-items: center; height: 40px; border-radius: 10px; overflow: hidden;
  background: var(--ink); border: 1px solid var(--line); pointer-events: auto; font-size: 14px; font-weight: 600; }
.pill button { height: 100%; padding: 0 12px; display: flex; align-items: center; gap: 8px; }
.pill button:hover { background: var(--ink2); }
.pill .power { color: var(--dim); }
.pill .power.on { color: var(--mint); }
.pill button + button { border-left: 1px solid var(--line); font-size: 18px; }

.subs { position: absolute; left: 0; right: 0; display: flex; justify-content: center; }
.panel-open .subs { right: 380px; }
.box { position: relative; max-width: 86%; pointer-events: auto; text-align: center; padding: 10px 58px;
  background: rgba(8, 22, 28, .82); border-radius: 12px; border-bottom: 3px solid transparent; }
.box.saved { border-bottom-color: var(--mint); }
.en { font-size: var(--size); font-weight: 650; line-height: 1.35; white-space: pre-line; }
.ko { font-size: calc(var(--size) * .78); line-height: 1.4; margin-top: 4px; color: #c9dddd; white-space: pre-line; }
.ko.blur { filter: blur(8px); } .ko.blur:hover { filter: none; }
.ko small { font-size: 12px; color: var(--dim); margin-left: 8px; }
.w { cursor: pointer; border-radius: 4px; }
.w:hover { background: var(--mint); color: var(--ink); }
.w.known { text-decoration: underline; text-decoration-color: var(--mint); text-decoration-thickness: 3px; text-underline-offset: 5px; }
.side { position: absolute; top: 50%; transform: translateY(-50%); font-size: 26px; padding: 8px; color: #c9dddd; }
.side:hover { color: var(--mint); } .side.replay { left: 9px; } .side.save { right: 9px; }
[data-tip]:hover::after { content: attr(data-tip); position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%);
  white-space: nowrap; background: var(--mint); color: var(--ink); font-size: 13px; font-weight: 600; padding: 5px 9px; border-radius: 6px; }
.side[data-tip]:hover::after { bottom: auto; top: 50%; left: calc(100% + 14px); transform: translateY(-50%); }
.side.replay[data-tip]:hover::after { left: auto; right: calc(100% + 14px); }

.pop { position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%); width: 340px; max-height: 46vh; overflow: auto;
  text-align: left; background: #f4faf9; color: #10252c; border-radius: 12px; padding: 16px; font-size: 15px; line-height: 1.5; }
.pop h3 { margin: 0; font-size: 22px; display: inline; } .pop .ipa { color: #4d6a70; margin-left: 8px; }
.pop .main { font-size: 18px; font-weight: 650; margin: 8px 0; } .pop .pos { color: #0f766e; font-weight: 650; margin-right: 6px; }
.pop p { margin: 4px 0; } .pop .def { color: #3c555b; font-size: 14px; }
.pop .acts { display: flex; gap: 8px; margin-top: 12px; }
.pop .acts button { background: #d5ebe8; border-radius: 8px; padding: 7px 12px; font-weight: 600; font-size: 14px; }
.pop .acts .primary { background: #0f766e; color: #fff; }

.panel { position: absolute; top: 0; right: 0; bottom: 0; width: 380px; background: var(--ink); border-left: 1px solid var(--line);
  pointer-events: auto; display: flex; flex-direction: column; font-size: 15px; }
.head { display: flex; align-items: stretch; height: 52px; border-bottom: 1px solid var(--line); padding: 0 8px; flex: none; }
.head button { padding: 0 11px; color: var(--dim); font-weight: 600; } .head button:hover { color: #fff; }
.head .tab.on { color: #fff; box-shadow: inset 0 -3px var(--mint); }
.head .gap { flex: 1; } .head .ico { font-size: 20px; } .head .ico.on { color: var(--mint); }
.bar { display: flex; gap: 8px; align-items: center; padding: 9px 12px; border-bottom: 1px solid var(--line); flex: none; font-size: 13px; color: var(--dim); }
.bar .ap { border: 1px solid var(--line); border-radius: 7px; padding: 5px 10px; } .bar .ap.on { background: var(--mint); color: var(--ink); font-weight: 650; border-color: var(--mint); }
.bar .gap { flex: 1; }
.list { flex: 1; overflow-y: auto; padding: 8px; scrollbar-color: var(--line) transparent; }
.row { display: grid; grid-template-columns: 1fr 34px; align-items: start; border-radius: 8px; border-left: 3px solid transparent; }
.row.gap-before { margin-top: 18px; }
.row:hover { background: var(--ink2); } .row.now { background: var(--ink2); border-left-color: var(--mint); }
.row .go { text-align: left; padding: 8px 4px 8px 10px; line-height: 1.4; white-space: pre-line; min-width: 0; overflow-wrap: anywhere; }
.row .sub { display: block; color: var(--dim); font-size: 13.5px; margin-top: 2px; }
.row .mk { font-size: 18px; padding: 9px 8px; color: #55757c; } .row .mk:hover, .row .mk.on { color: var(--mint); }
.count { color: var(--mint); font-size: 13px; margin-left: 8px; }
.empty { color: var(--dim); line-height: 1.65; padding: 24px 14px; }
.form { padding: 8px 10px; }
.form label { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.form select, .form input[type=number] { background: var(--ink2); border: 1px solid var(--line); border-radius: 7px; padding: 6px 8px; width: 150px; }
.form option { background: var(--ink2); } .form input[type=checkbox] { width: 20px; height: 20px; accent-color: #2dd4bf; }
.form p { color: var(--dim); font-size: 13px; line-height: 1.7; } kbd { background: var(--ink2); border: 1px solid var(--line); border-radius: 4px; padding: 1px 6px; color: #fff; }
.toast { position: absolute; top: 40px; left: 50%; transform: translateX(-50%); background: var(--mint); color: var(--ink); font-weight: 650; font-size: 15px; padding: 10px 18px; border-radius: 9px; }
`;
