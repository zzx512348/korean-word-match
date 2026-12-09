(function () {
  "use strict";

  const STORAGE_KEY = "ko-zh-match-best-v1";
  const COLS = 4;

  const state = {
    themeId: THEMES[0].id,
    pairs: 6,
    cards: [],
    firstEl: null,
    lock: true,
    moves: 0,
    matched: 0,
    score: 0,
    combo: 0,
    startedAt: 0,
    elapsed: 0,
    timerId: null,
    soundOn: true,
    speakOn: true,
    lastWord: null
  };

  const el = {
    theme: document.getElementById("themeSelect"),
    level: document.getElementById("levelSelect"),
    start: document.getElementById("startBtn"),
    board: document.getElementById("board"),
    score: document.getElementById("scoreView"),
    moves: document.getElementById("movesView"),
    time: document.getElementById("timeView"),
    best: document.getElementById("bestView"),
    bar: document.getElementById("progressBar"),
    sound: document.getElementById("soundToggle"),
    speak: document.getElementById("speakToggle"),
    result: document.getElementById("result"),
    resultTitle: document.getElementById("resultTitle"),
    resultSub: document.getElementById("resultSub"),
    resultScore: document.getElementById("resultScore"),
    resultMoves: document.getElementById("resultMoves"),
    resultTime: document.getElementById("resultTime"),
    resultRecord: document.getElementById("resultRecord"),
    again: document.getElementById("againBtn"),
    closeResult: document.getElementById("closeResultBtn"),
    detailEmpty: document.getElementById("detailEmpty"),
    detailBody: document.getElementById("detailBody"),
    detailKo: document.getElementById("detailKo"),
    detailZh: document.getElementById("detailZh"),
    detailEx: document.getElementById("detailEx"),
    speakBtn: document.getElementById("speakBtn")
  };

  /* ---------------- helpers ---------------- */

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function fmtTime(ms) {
    const total = Math.floor(ms / 1000);
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return m + ":" + s;
  }

  function currentTheme() {
    return THEMES.find((t) => t.id === state.themeId) || THEMES[0];
  }

  function bestKey() {
    return state.themeId + ":" + state.pairs;
  }

  function readBest() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch (err) {
      return {};
    }
  }

  function writeBest(map) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (err) {
      /* 저장 공간을 쓸 수 없으면 조용히 넘어감 / 无法写入存储时静默跳过 */
    }
  }

  function showBest() {
    const best = readBest()[bestKey()];
    el.best.textContent = best ? best.score : "—";
  }

  /* ---------------- sound ---------------- */

  let audioCtx = null;

  function ctx() {
    if (!state.soundOn) return null;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (err) {
      return null;
    }
  }

  function tone(freq, delay, dur, type, vol) {
    const c = ctx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    const t0 = c.currentTime + delay;
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.07, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function sfx(kind) {
    if (!state.soundOn) return;
    if (kind === "flip") tone(520, 0, 0.09, "triangle", 0.05);
    if (kind === "match") {
      tone(660, 0, 0.12, "sine", 0.07);
      tone(990, 0.1, 0.16, "sine", 0.06);
    }
    if (kind === "wrong") {
      tone(300, 0, 0.1, "sawtooth", 0.045);
      tone(220, 0.1, 0.16, "sawtooth", 0.04);
    }
    if (kind === "win") {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.3, "sine", 0.06));
    }
  }

  /* ---------------- speech ---------------- */

  let koVoice = null;

  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const voices = window.speechSynthesis.getVoices() || [];
    koVoice = voices.find((v) => /ko(-|_)?KR/i.test(v.lang)) || voices.find((v) => /^ko/i.test(v.lang)) || null;
  }

  if ("speechSynthesis" in window) {
    pickVoice();
    window.speechSynthesis.addEventListener("voiceschanged", pickVoice);
  }

  function speak(text) {
    if (!state.speakOn || !text) return;
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new window.SpeechSynthesisUtterance(text);
      utter.lang = "ko-KR";
      utter.rate = 0.92;
      utter.pitch = 1;
      if (koVoice) utter.voice = koVoice;
      window.speechSynthesis.speak(utter);
    } catch (err) {
      /* 음성 합성을 쓸 수 없으면 조용히 넘어감 / 无法使用语音合成时静默跳过 */
    }
  }

  /* ---------------- rendering ---------------- */

  function buildSelects() {
    el.theme.innerHTML = "";
    THEMES.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.ko + " (" + t.words.length + "단어 / " + t.words.length + "个词)";
      el.theme.appendChild(opt);
    });
    el.theme.value = state.themeId;
    el.level.value = String(state.pairs);
    el.sound.checked = state.soundOn;
    el.speak.checked = state.speakOn;
  }

  function updateHud() {
    el.score.textContent = state.score;
    el.moves.textContent = state.moves;
    el.time.textContent = fmtTime(state.elapsed);
    const pct = state.pairs ? (state.matched / state.pairs) * 100 : 0;
    el.bar.style.width = pct + "%";
  }

  function renderDetail(word) {
    state.lastWord = word;
    el.detailEmpty.hidden = true;
    el.detailBody.hidden = false;
    el.detailKo.textContent = word.ko;
    el.detailZh.textContent = word.zh;
    el.detailEx.textContent = word.exKo + " / " + word.exZh;
  }

  function resetDetail() {
    state.lastWord = null;
    el.detailBody.hidden = true;
    el.detailEmpty.hidden = false;
  }

  function makeCard(card, index) {
    const btn = document.createElement("div");
    btn.className = "card enter";
    btn.setAttribute("role", "button");
    btn.setAttribute("tabindex", "0");
    btn.style.animationDelay = Math.min(index * 28, 420) + "ms";
    btn.dataset.pair = card.pairId;
    btn.dataset.lang = card.lang;
    btn.setAttribute(
      "aria-label",
      card.lang === "ko" ? "한국어 카드: " + card.text : "중국어 카드: " + card.text
    );
    btn.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter" || evt.key === " ") {
        evt.preventDefault();
        btn.click();
      }
    });

    const front = document.createElement("div");
    front.className = "face face-front";
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = "?";
    const hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = "단어 / 单词";
    front.append(mark, hint);

    const back = document.createElement("div");
    back.className = "face face-back " + (card.lang === "ko" ? "is-ko" : "is-zh");
    const word = document.createElement("span");
    word.className = "word";
    word.textContent = card.text;
    const lang = document.createElement("span");
    lang.className = "lang";
    lang.textContent = card.lang === "ko" ? "한국어 / 韩语" : "중국어 / 中文";
    back.append(word, lang);

    btn.append(front, back);
    btn.addEventListener("click", () => onCardClick(btn, card));
    return btn;
  }

  function renderBoard() {
    el.board.innerHTML = "";
    el.board.style.setProperty("--cols", String(COLS));
    state.cards.forEach((card, i) => el.board.appendChild(makeCard(card, i)));
  }

  /* ---------------- game flow ---------------- */

  function startGame() {
    stopTimer();
    state.firstEl = null;
    state.lock = true;
    state.moves = 0;
    state.matched = 0;
    state.score = 0;
    state.combo = 0;
    state.elapsed = 0;
    state.cards = [];

    el.result.hidden = true;
    el.resultRecord.hidden = true;
    resetDetail();

    const words = shuffle(currentTheme().words).slice(0, state.pairs);
    words.forEach((word, i) => {
      state.cards.push({ pairId: i, lang: "ko", text: word.ko, word: word });
      state.cards.push({ pairId: i, lang: "zh", text: word.zh, word: word });
    });
    state.cards = shuffle(state.cards);

    renderBoard();
    updateHud();
    showBest();
    state.lock = false;
  }

  function onCardClick(node, card) {
    if (state.lock) return;
    if (node.classList.contains("is-matched") || node.classList.contains("is-flipped")) return;

    if (!state.timerId) startTimer();

    node.classList.add("is-flipped");
    sfx("flip");

    if (!state.firstEl) {
      state.firstEl = node;
      return;
    }

    const first = state.firstEl;
    state.firstEl = null;
    state.moves += 1;
    state.lock = true;

    const isMatch = first.dataset.pair === node.dataset.pair && first.dataset.lang !== node.dataset.lang;

    if (isMatch) {
      state.combo += 1;
      const gain = 10 + Math.min(state.combo - 1, 3) * 5;
      state.score += gain;
      state.matched += 1;
      first.classList.add("is-matched");
      node.classList.add("is-matched");
      [first, node].forEach((item) => {
        item.setAttribute("aria-disabled", "true");
        item.setAttribute("tabindex", "-1");
      });
      sfx("match");
      renderDetail(card.word);
      speak(card.word.ko);
      updateHud();
      state.lock = false;

      if (state.matched === state.pairs) {
        window.setTimeout(win, 520);
      }
    } else {
      state.combo = 0;
      state.score = Math.max(0, state.score - 2);
      first.classList.add("is-wrong");
      node.classList.add("is-wrong");
      sfx("wrong");
      updateHud();
      window.setTimeout(() => {
        [first, node].forEach((item) => item.classList.add("is-closing"));
      }, 400);
      window.setTimeout(() => {
        [first, node].forEach((item) => item.classList.remove("is-flipped", "is-wrong", "is-closing"));
        state.lock = false;
      }, 840);
    }
  }

  function startTimer() {
    state.startedAt = Date.now();
    state.timerId = window.setInterval(() => {
      state.elapsed = Date.now() - state.startedAt;
      el.time.textContent = fmtTime(state.elapsed);
    }, 100);
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function win() {
    stopTimer();
    state.lock = true;
    const finalTime = state.startedAt ? Date.now() - state.startedAt : 0;
    state.elapsed = finalTime;
    el.time.textContent = fmtTime(finalTime);
    sfx("win");

    const map = readBest();
    const key = bestKey();
    const prev = map[key];
    const isRecord = !prev || state.score > prev.score || (state.score === prev.score && finalTime < prev.time);
    if (isRecord) {
      map[key] = { score: state.score, time: finalTime };
      writeBest(map);
    }

    el.resultTitle.textContent = "축하합니다! / 恭喜你！";
    el.resultSub.textContent = "모든 짝을 맞췄어요 / 全部配对成功";
    el.resultScore.textContent = state.score;
    el.resultMoves.textContent = state.moves;
    el.resultTime.textContent = fmtTime(finalTime);
    el.resultRecord.hidden = !isRecord;
    el.result.hidden = false;
    showBest();
  }

  /* ---------------- wiring ---------------- */

  el.start.addEventListener("click", startGame);
  el.again.addEventListener("click", startGame);
  el.closeResult.addEventListener("click", () => {
    el.result.hidden = true;
  });

  el.theme.addEventListener("change", () => {
    state.themeId = el.theme.value;
    startGame();
  });

  el.level.addEventListener("change", () => {
    state.pairs = Number(el.level.value) || 6;
    startGame();
  });

  el.sound.addEventListener("change", () => {
    state.soundOn = el.sound.checked;
    if (state.soundOn) sfx("flip");
  });

  el.speak.addEventListener("change", () => {
    state.speakOn = el.speak.checked;
    if (!state.speakOn && "speechSynthesis" in window) window.speechSynthesis.cancel();
  });

  el.speakBtn.addEventListener("click", () => {
    if (state.lastWord) speak(state.lastWord.ko);
  });

  document.addEventListener("keydown", (evt) => {
    if (evt.key === "Escape" && !el.result.hidden) el.result.hidden = true;
  });

  buildSelects();
  startGame();
})();
