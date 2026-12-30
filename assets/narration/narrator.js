/* App Summary and Use — spoken guide for the Texas buildout app.
   One player per page. Segments live in assets/narration/segments.json; audio beside it.
   Rules: never loops; a finished segment does not start the next unless "Play all" was pressed;
   the welcome auto-starts at most once per visit and only if the browser allows it; the On/Off
   switch (shared with the shell through postMessage and localStorage) hides everything and stops audio. */
(function () {
  const KEY = "c4.summaryVoice";           // "on" | "off"
  const PLAYED = "c4.summaryVoice.welcomed"; // sessionStorage: welcome already offered this visit
  const page = /map\.html/.test(location.pathname) ? "map" : "model";
  const base = (document.currentScript && document.currentScript.src.replace(/narrator\.js.*$/, "")) || "assets/narration/";
  const store = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const session = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };

  /* Which segment belongs to which panel. Selectors are tried in order; the first match gets the button. */
  const PLACES = {
    model: [
      ["01-welcome", ["header .brandrow > div", "header"]],
      ["02-impact-model", ["section.panel:nth-of-type(1) .ph"]],
      ["03-rates", ["#ratek"], "before"],
      ["04-reliability", ["#relk"], "before"],
      ["05-battery-case", ["#playSec .ph"]]
    ],
    map: [
      ["01-welcome", ["header .brandrow > div", "header"]],
      ["06-map-today", ["#mk"], "before"],
      ["07-clusters", ["#dcInfo"], "before"],
      ["08-feeder-to-property", ["#feederSec .ph", "#feederSec"]],
      ["09-three-events", ["#feederSec .ph", "#feederSec"]],
      ["10-evidence", ["#src"], "before"]
    ]
  };

  const css = `
  .c4n-btn{display:inline-flex;align-items:center;gap:6px;margin:0 0 0 10px;padding:4px 10px;border-radius:999px;border:1px solid #cfae70;background:#fbf7ee;color:#0d2238;font:600 12px/1.2 Inter,system-ui,sans-serif;cursor:pointer;vertical-align:middle;white-space:nowrap}
  .c4n-btn[aria-pressed="true"]{background:#0d2238;color:#fff;border-color:#0d2238}
  .c4n-btn .ic{font-size:11px}
  .c4n-row{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px}
  header .c4n-btn{background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.45);margin:8px 0 0}
  #c4nBar{position:fixed;left:50%;transform:translateX(-50%);bottom:10px;width:min(760px,calc(100% - 20px));background:#0d2238;color:#fff;border:1px solid #2c4a6b;border-top:3px solid #e2b04a;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.35);z-index:60;display:none;font-family:Inter,system-ui,sans-serif}
  #c4nBar.on{display:block}
  #c4nBar .top{display:flex;align-items:center;gap:10px;padding:8px 12px}
  #c4nBar .top b{font-size:13px;color:#e2b04a;white-space:nowrap}
  #c4nBar .ttl{flex:1;font-size:13px;color:#dbe4ec;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #c4nBar button{background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.3);border-radius:7px;padding:5px 9px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}
  #c4nBar button.pri{background:#e2b04a;color:#0d2238;border-color:#e2b04a}
  #c4nBar input[type=range]{width:160px}
  #c4nBar .time{font-size:11px;color:#c9d3dc;min-width:72px;text-align:right}
  #c4nTx{display:none;max-height:18vh;overflow:auto;padding:4px 14px 12px;font-size:13.5px;line-height:1.5;color:#c9d3dc;border-top:1px solid #2c4a6b}
  #c4nTx.on{display:block}
  #c4nTx p{margin:6px 0;opacity:.55}
  #c4nTx p.cur{opacity:1;color:#fff}
  #c4nPrompt{position:fixed;left:50%;transform:translateX(-50%);bottom:12px;background:#0d2238;color:#fff;border:1px solid #e2b04a;border-radius:999px;padding:8px 10px 8px 16px;display:none;align-items:center;gap:10px;z-index:61;font:14px Inter,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)}
  #c4nPrompt.on{display:flex}
  #c4nPrompt button{border-radius:999px;border:0;padding:6px 12px;font:600 13px Inter,system-ui,sans-serif;cursor:pointer}
  #c4nPrompt .go{background:#e2b04a;color:#0d2238}
  #c4nPrompt .no{background:transparent;color:#c9d3dc}
  body.c4n-off .c4n-btn,body.c4n-off #c4nBar,body.c4n-off #c4nPrompt{display:none!important}
  @media(max-width:700px){#c4nBar .top{flex-wrap:wrap}#c4nBar input[type=range]{width:100%}#c4nBar .ttl{white-space:normal}}
  `;

  let segs = [], cur = null, playAll = false, audio = new Audio(), ui = {};
  audio.preload = "none";

  function enabled() { return store.get(KEY, "on") !== "off"; }
  function setEnabled(on, fromShell) {
    store.set(KEY, on ? "on" : "off");
    document.body.classList.toggle("c4n-off", !on);
    if (!on) { stop(); ui.prompt && ui.prompt.classList.remove("on"); }
    if (!fromShell && parent !== window) parent.postMessage({ from: page, narration: on ? "on" : "off" }, "*");
  }

  function fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

  function build() {
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const bar = document.createElement("div"); bar.id = "c4nBar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "App Summary and Use player");
    bar.innerHTML = `<div class="top"><b>App Summary and Use</b><span class="ttl" id="c4nTtl"></span><button class="pri" id="c4nPlay" aria-label="Play or pause">▶</button><input type="range" id="c4nSeek" min="0" max="1000" value="0" aria-label="Position"><span class="time" id="c4nTime">0:00 / 0:00</span><button id="c4nAll" title="Play every segment on this page in order">Play all</button><button id="c4nTxBtn" aria-pressed="false">Transcript</button><button id="c4nRate" title="Speed">1×</button><button id="c4nClose" aria-label="Close">✕</button></div><div id="c4nTx"></div>`;
    document.body.appendChild(bar);
    const pr = document.createElement("div"); pr.id = "c4nPrompt";
    pr.innerHTML = `<span>Listen to a 45-second guide to this app?</span><button class="go">▶ Listen</button><button class="no">Not now</button>`;
    document.body.appendChild(pr);
    ui = { bar, prompt: pr, ttl: bar.querySelector("#c4nTtl"), play: bar.querySelector("#c4nPlay"), seek: bar.querySelector("#c4nSeek"), time: bar.querySelector("#c4nTime"), tx: bar.querySelector("#c4nTx"), txBtn: bar.querySelector("#c4nTxBtn"), rate: bar.querySelector("#c4nRate") };
    ui.play.addEventListener("click", () => { if (!cur) return; audio.paused ? audio.play().catch(() => {}) : audio.pause(); });
    ui.seek.addEventListener("input", () => { if (audio.duration) audio.currentTime = ui.seek.value / 1000 * audio.duration; });
    bar.querySelector("#c4nAll").addEventListener("click", () => { playAll = true; start(PLACES[page][0][0]); });
    ui.txBtn.addEventListener("click", () => { const on = !ui.tx.classList.contains("on"); ui.tx.classList.toggle("on", on); ui.txBtn.setAttribute("aria-pressed", on); });
    ui.rate.addEventListener("click", () => { const r = audio.playbackRate >= 1.25 ? 1 : audio.playbackRate >= 1 ? 1.25 : 1; audio.playbackRate = r === 1 && audio.playbackRate === 1 ? 1.25 : r; ui.rate.textContent = audio.playbackRate + "×"; });
    bar.querySelector("#c4nClose").addEventListener("click", () => { stop(); bar.classList.remove("on"); });
    pr.querySelector(".go").addEventListener("click", () => { pr.classList.remove("on"); start("01-welcome"); });
    pr.querySelector(".no").addEventListener("click", () => { pr.classList.remove("on"); });
    // Transcript is closed by default and only opens when pressed; it is never remembered as open.

    audio.addEventListener("timeupdate", () => { if (!audio.duration) return; ui.seek.value = Math.round(audio.currentTime / audio.duration * 1000); ui.time.textContent = fmt(audio.currentTime) + " / " + fmt(audio.duration); highlight(); });
    audio.addEventListener("play", () => { ui.play.textContent = "❚❚"; markButtons(); });
    audio.addEventListener("pause", () => { ui.play.textContent = "▶"; markButtons(); });
    audio.addEventListener("ended", () => {
      ui.play.textContent = "▶"; markButtons();
      if (playAll) { const list = PLACES[page].map(p => p[0]); const i = list.indexOf(cur.id); if (i >= 0 && i < list.length - 1) { start(list[i + 1]); return; } }
      playAll = false; // never loops, never auto-advances otherwise
    });

    // Buttons in the panels
    for (const [id, sels, where] of PLACES[page]) {
      const seg = segs.find(s => s.id === id); if (!seg) continue;
      let host = null; for (const s of sels) { host = document.querySelector(s); if (host) break; }
      if (!host) continue;
      const b = document.createElement("button"); b.type = "button"; b.className = "c4n-btn"; b.dataset.seg = id; b.setAttribute("aria-pressed", "false");
      b.innerHTML = `<span class="ic">▶</span> Listen · ${seg.title.split("·")[0].trim()}`;
      b.addEventListener("click", () => { playAll = false; if (cur && cur.id === id && !audio.paused) audio.pause(); else start(id); });
      if (where === "before") { host.parentNode.insertBefore(wrapRow(b, host), host); } else host.appendChild(b);
    }
  }
  function wrapRow(b, host) { const prev = host.previousElementSibling; if (prev && prev.classList.contains("c4n-row")) { prev.appendChild(b); return document.createComment(""); } const r = document.createElement("div"); r.className = "c4n-row"; r.appendChild(b); return r; }

  function markButtons() { document.querySelectorAll(".c4n-btn").forEach(b => { const active = cur && b.dataset.seg === cur.id && !audio.paused; b.setAttribute("aria-pressed", active ? "true" : "false"); b.querySelector(".ic").textContent = active ? "❚❚" : "▶"; }); }

  function highlight() {
    if (!cur || !audio.duration) return;
    const words = cur.paragraphs.map(p => p.split(/\s+/).length), total = words.reduce((a, b) => a + b, 0);
    let acc = 0, idx = 0, f = audio.currentTime / audio.duration;
    for (let i = 0; i < words.length; i++) { acc += words[i]; if (f <= acc / total) { idx = i; break; } idx = i; }
    ui.tx.querySelectorAll("p").forEach((p, i) => p.classList.toggle("cur", i === idx));
  }

  function start(id) {
    const seg = segs.find(s => s.id === id); if (!seg || !enabled()) return;
    cur = seg; audio.src = base + seg.file.replace(/^assets\/narration\//, "") + "?v=" + (seg.v || 1); audio.loop = false;
    ui.ttl.textContent = seg.title; ui.tx.innerHTML = seg.paragraphs.map(p => `<p>${p}</p>`).join("");
    ui.bar.classList.add("on"); ui.seek.value = 0; ui.tx.classList.remove("on"); ui.txBtn.setAttribute("aria-pressed", "false");
    const p = audio.play(); p.catch(() => { ui.play.textContent = "▶"; }); return p;
  }
  function stop() { audio.pause(); try { audio.currentTime = 0; } catch (e) {} playAll = false; markButtons(); }

  /* Shell messages: enable/disable, autoplay attempt, stop on tab switch */
  addEventListener("message", e => {
    const d = e.data || {}; if (d.from !== "shell") return;
    if (d.narration === "on" || d.narration === "off") setEnabled(d.narration === "on", true);
    if (d.cmd === "narrateWelcome") offerWelcome(true);
    if (d.cmd === "narrateTab") onSelect("tab");
    if (d.cmd === "narrateStop") stop();
  });

  /* Selection-triggered segments: play once per visit when the user opens the thing the segment describes.
     Tabs: the tab's overview. Cluster: "Clusters". Never repeats on its own; the Listen button replays it. */
  const SELECT = { tab: page === "map" ? "06-map-today" : "02-impact-model", cluster: "07-clusters" };
  function onSelect(what) {
    const id = SELECT[what]; if (!id || !enabled() || !segs.length) return;
    const k = PLAYED + "." + id; if (session.get(k)) return;
    if (cur && !audio.paused && cur.id !== id) return; // don't cut off something the user chose
    session.set(k, "1");
    const p = start(id); if (p) p.catch(() => { ui.bar.classList.add("on"); ui.play.textContent = "▶"; });
  }

  function offerWelcome(force) {
    if (!enabled()) return;
    if (!force && session.get(PLAYED)) return;
    session.set(PLAYED, "1"); session.set(PLAYED + "." + SELECT.tab, "1");
    const p = start("01-welcome");
    if (p) p.then(() => ui.prompt.classList.remove("on")).catch(() => { ui.bar.classList.remove("on"); ui.prompt.classList.add("on"); });
  }

  fetch(base + "segments.json", { cache: "no-cache" }).then(r => r.json()).then(list => {
    segs = list; build();
    document.body.classList.toggle("c4n-off", !enabled());
    // The model page is the landing tab in the shell; standalone pages offer the welcome themselves.
    const embedded = location.search.includes("embed");
    if (!embedded || page === "model") setTimeout(() => offerWelcome(false), 600);
  }).catch(() => {});

  window.C4Narrator = { start, stop, setEnabled, enabled, onSelect, get el() { return audio; } };
})();
