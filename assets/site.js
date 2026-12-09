(() => {
  const DATA = window.SITE_DATA;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SVG_NS = "http://www.w3.org/2000/svg";

  const $ = (selector, root = document) => root.querySelector(selector);
  const el = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  };
  const icon = (name, className = "") => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", `ico ${className}`.trim());
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", `#i-${name}`);
    svg.append(use);
    return svg;
  };
  /* The eval player reads tenths; the hero's clock reads whole seconds. */
  const clock = (t) => {
    const whole = Math.max(0, t);
    const minutes = Math.floor(whole / 60);
    return `${minutes}:${(whole - minutes * 60).toFixed(1).padStart(4, "0")}`;
  };
  const shortClock = (t) => {
    const whole = Math.max(0, Math.floor(t || 0));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  };
  const setPressed = (buttons, active) => {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button === active));
  };
  const sf6Clip = (id) => DATA.sf6.find((clip) => clip.id === id);
  const celesteClip = (id) => DATA.celeste.find((clip) => clip.id === id);

  /* Language: English lives in index.html and in the strings below, and zh.js maps them to Chinese. */
  const ZH = window.SITE_ZH;
  const LANG_KEY = "game-anything-lang";
  let lang = "en";
  try {
    if (localStorage.getItem(LANG_KEY) === "zh") lang = "zh";
  } catch { /* Private windows can refuse storage. */ }
  const tr = (en, key = en) => (lang === "zh" && ZH[key]) || en;
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const bindings = [];
  const onLanguage = [];
  const paint = ([node, attribute, en, key]) => {
    if (attribute) node.setAttribute(attribute, tr(en, key));
    else node.innerHTML = tr(en, key);
  };
  const bind = (node, attribute, en, key = en) => {
    const binding = [node, attribute, en, key];
    bindings.push(binding);
    paint(binding);
    return node;
  };
  for (const node of document.querySelectorAll("[data-t]")) bind(node, null, node.innerHTML, node.dataset.t);
  for (const node of document.querySelectorAll("[data-t-aria]")) bind(node, "aria-label", node.getAttribute("aria-label"), node.dataset.tAria);
  for (const node of document.querySelectorAll("[data-t-alt]")) bind(node, "alt", node.alt, node.dataset.tAlt);
  const langButton = $("#lang-toggle");
  const showLanguage = () => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    langButton.textContent = lang === "zh" ? "EN" : "中文";
    langButton.lang = lang === "zh" ? "en" : "zh-CN";
    langButton.setAttribute("aria-label", lang === "zh" ? "Switch to English" : "切换到中文");
  };
  showLanguage();
  langButton.addEventListener("click", () => {
    lang = lang === "zh" ? "en" : "zh";
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch { /* The choice then lasts only for this page. */ }
    showLanguage();
    bindings.forEach(paint);
    onLanguage.forEach((update) => update());
  });

  /* The nav marks the section that crosses a line a little above the middle of the window. */
  const navLinks = [...document.querySelectorAll(".nav__links a")];
  const navSections = navLinks.map((link) => $(link.getAttribute("href")));
  const sectionsInView = new Set();
  const sectionWatch = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) sectionsInView.add(entry.target);
      else sectionsInView.delete(entry.target);
    }
    navLinks.forEach((link, index) => {
      if (sectionsInView.has(navSections[index])) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }, { rootMargin: "-40% 0px -60% 0px" });
  navSections.forEach((section) => sectionWatch.observe(section));

  /* Copy link */
  const shareUrl = window.SITE_SHARE_URL || location.href.split("#")[0];
  for (const button of document.querySelectorAll("[data-copy-link]")) {
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        button.textContent = tr("Copied");
        setTimeout(() => { button.textContent = tr("Copy link"); }, 1800);
      } catch {
        let field = button.parentElement.querySelector(".copy-field");
        if (!field) {
          field = el("input", { class: "copy-field", readonly: "", value: shareUrl, "aria-label": tr("Link to this page") });
          button.after(field);
        }
        field.focus();
        field.select();
        button.textContent = tr("Select the link");
      }
    });
  }

  /* Copy the BibTeX */
  for (const button of document.querySelectorAll("[data-copy-cite]")) {
    button.addEventListener("click", async () => {
      const text = $("#cite-bib").textContent;
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = tr("Copied");
        setTimeout(() => { button.textContent = tr("Copy BibTeX"); }, 1800);
      } catch {
        const range = document.createRange();
        range.selectNodeContents($("#cite-bib"));
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }
    });
  }

  /* The hero: one side-by-side clip drawn onto two frames, so original and recreation can never drift apart.
     Every game on the page can be watched here, in the order the cards run. A game whose two sides are not the
     same inputs says so on its recreation label, and one whose clip carries its own labels shows none. */
  const LABELS = [["Original", "label-original"], ["Recreation", "label-recreation"]];
  const HERO = {
    film: {
      src: "media/promo/promo.mp4", single: true, sound: true, tags: false,
      stills: ["media/promo/promo-poster.webp", "media/promo/promo-poster.webp"],
      alt: [["The Recreate-AAA promo film", "alt-film"], [""]],
    },
    elden: {
      src: "media/elden/demo.mp4", start: 4, link: "games/elden/",
      stills: ["media/figures/hero-elden-original.webp", "media/figures/hero-elden-recreation.webp"],
      alt: [["The original Elden Ring: Radahn above the arena among floating purple rocks", "alt-elden-a"], ["The recreation at the same moment", "alt-elden-b"]],
    },
    gta: {
      src: "media/gta/demo.mp4", link: "games/gta/",
      stills: ["media/figures/hero-gta-original.webp", "media/figures/hero-gta-recreation.webp"],
      alt: [["The original GTA VI: a man crouched by a workbench as a light bursts overhead"], ["The recreation at the same moment"]],
    },
    nier: {
      src: "media/nier/demo.mp4", link: "games/nier/",
      stills: ["media/figures/nier-original.webp", "media/figures/nier-recreation.webp"],
      alt: [["The original NieR:Automata: 2B and 9S facing the Amusement Park Goliath Tank", "alt-nier-a"], ["The recreation at the same moment", "alt-nier-b"]],
    },
    odyssey: {
      src: "media/odyssey/demo.mp4", tags: false,
      stills: ["media/figures/odyssey-original.webp", "media/figures/odyssey-recreation.webp"],
      alt: [["The original Assassin's Creed Odyssey: the eagle Ikaros gliding over a village", "alt-odyssey-a"], ["The recreation at the same moment", "alt-odyssey-b"]],
    },
    wukong: {
      src: "media/wukong/demo.mp4", link: "games/wukong/",
      stills: ["media/figures/wukong-original.webp", "media/figures/wukong-recreation.webp"],
      alt: [["The original Black Myth: Wukong: the Destined One's golden clones swarming Kang-Jin Loong on the ice", "alt-wukong-a"], ["The recreation at the same point in the fight", "alt-wukong-b"]],
    },
    sekiro: {
      src: "media/sekiro/demo.mp4",
      stills: ["media/figures/sekiro-original.webp", "media/figures/sekiro-recreation.webp"],
      alt: [["The original Sekiro: Wolf heading out from the Dilapidated Temple", "alt-sekiro-a"], ["The recreation on the same route", "alt-sekiro-b"]],
      labels: [null, ["Recreation, same route", "label-recreation-route"]],
    },
    sf6: {
      src: sf6Clip("04").src,
      stills: ["media/figures/hero-sf6-original.webp", "media/figures/hero-sf6-recreation.webp"],
      alt: [["The original Street Fighter 6, Ryu throwing a Hadoken at Ken"], ["The recreation at the same input time, throwing the same Hadoken"]],
    },
    celeste: {
      src: celesteClip("ckpt0-wavedash").src,
      stills: ["media/figures/hero-celeste-original.webp", "media/figures/hero-celeste-recreation.webp"],
      alt: [["The original Celeste, Madeline at the start of Chapter 1"], ["The recreation of the same screen at the same input time"]],
    },
    pvz: {
      src: "media/pvz/demo.mp4",
      stills: ["media/figures/pvz-original.webp", "media/figures/pvz-recreation.webp"],
      alt: [["The original Plants vs. Zombies, pool level 3-7: three Sunflowers planted as the first zombie walks in", "alt-pvz-a"], ["The rebuild after the same plantings at the same moments", "alt-pvz-b"]],
      labels: [null, ["Recreation, same plantings", "label-recreation-plantings"]],
    },
  };

  class HeroPlayer {
    constructor() {
      this.root = $(".hero");
      this.frames = [...document.querySelectorAll("#hero-compare .frame")];
      this.stills = this.frames.map((frame) => $(".frame__still", frame));
      this.canvases = this.frames.map((frame) => $("canvas", frame));
      this.contexts = this.canvases.map((canvas) => canvas.getContext("2d"));
      this.tags = this.frames.map((frame) => $(".tag", frame));
      this.switcher = $(".switch");
      this.playButton = $("#hero-play");
      this.clockNode = $("#hero-clock");
      this.seekInput = $("#hero-seek");
      this.link = $("#hero-link");
      this.compare = $("#hero-compare");
      this.soundButton = $("#hero-sound");
      this.buttons = [...document.querySelectorAll(".switch button[data-game]")];
      this.video = el("video", { muted: "", playsinline: "", loop: "", preload: "auto", class: "media-source", "aria-hidden": "true", tabindex: "-1" });
      this.video.muted = true;
      this.root.append(this.video);
      this.wantsPlay = !reducedMotion;
      this.visible = true;
      this.pendingStart = null;

      this.playButton.addEventListener("click", () => (this.video.paused ? this.play() : this.pause()));
      this.soundButton.addEventListener("click", () => { this.video.muted = !this.video.muted; this.showState(); });
      this.video.addEventListener("play", () => { this.showState(); this.loop(); });
      this.video.addEventListener("pause", () => this.showState());
      this.video.addEventListener("loadedmetadata", () => {
        if (this.pendingStart !== null) {
          this.video.currentTime = this.pendingStart;
          this.pendingStart = null;
        }
        this.sync();
      });
      this.video.addEventListener("loadeddata", () => {
        this.draw();
        if (this.wantsPlay && this.visible) this.video.play().catch(() => this.showState());
      });
      this.video.addEventListener("seeked", () => { this.draw(); this.sync(); });
      this.video.addEventListener("timeupdate", () => this.sync());
      this.seekInput.addEventListener("input", () => {
        this.video.currentTime = Number(this.seekInput.value);
        this.sync();
      });
      for (const button of this.buttons) button.addEventListener("click", () => this.select(button.dataset.game));
      new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        if (this.visible && this.wantsPlay) this.video.play().catch(() => {});
        else if (!this.visible && !this.video.paused) this.video.pause();
      }, { threshold: 0.2 }).observe($("#hero-compare"));
      onLanguage.push(() => this.label());
    }

    select(id) {
      const game = HERO[id];
      this.id = id;
      const pressed = this.buttons.find((button) => button.dataset.game === id);
      setPressed(this.buttons, pressed);
      /* Bring the chosen name into the row where the names scroll, without moving the page. */
      const item = pressed.parentElement;
      const { scrollLeft, clientWidth } = this.switcher;
      if (item.offsetLeft < scrollLeft + 28 || item.offsetLeft + item.offsetWidth > scrollLeft + clientWidth - 40) {
        this.switcher.scrollLeft = Math.max(0, item.offsetLeft - 28);
      }
      this.stills.forEach((still, index) => { still.src = game.stills[index]; });
      this.compare.classList.toggle("is-single", !!game.single);
      this.soundButton.hidden = !game.sound;
      this.video.muted = true; // every clip starts silent; the film's sound is one click away
      this.canvases.forEach((canvas) => canvas.classList.remove("is-live"));
      this.link.hidden = !game.link;
      if (game.link) this.link.href = game.link;
      this.pendingStart = game.start || null;
      this.seekInput.value = String(game.start || 0);
      this.seekInput.style.setProperty("--pct", "0%");
      this.video.src = game.src;
      this.video.load();
      this.label();
    }

    label() {
      const game = HERO[this.id];
      this.stills.forEach((still, index) => { still.alt = tr(...game.alt[index]); });
      this.tags.forEach((tag, index) => {
        tag.hidden = game.tags === false;
        tag.textContent = tr(...(game.labels?.[index] ?? LABELS[index]));
      });
      this.showState();
    }

    draw() {
      const { video } = this;
      if (video.readyState < 2 || !video.videoWidth) return;
      const single = HERO[this.id]?.single;
      const width = single ? video.videoWidth : video.videoWidth / 2;
      const height = video.videoHeight;
      (single ? this.canvases.slice(0, 1) : this.canvases).forEach((canvas, side) => {
        if (canvas.width !== Math.round(width) || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        this.contexts[side].drawImage(video, side * width, 0, width, height, 0, 0, width, height);
        canvas.classList.add("is-live");
      });
    }

    sync() {
      const duration = this.video.duration;
      if (!duration) return;
      const t = Math.min(this.video.currentTime || 0, duration);
      this.seekInput.max = String(duration);
      this.seekInput.value = String(t);
      this.seekInput.style.setProperty("--pct", `${(t / duration) * 100}%`);
      this.clockNode.textContent = `${shortClock(t)} / ${shortClock(duration)}`;
    }

    loop() {
      if (this.looping) return;
      this.looping = true;
      const tick = () => {
        this.draw();
        this.sync();
        if (this.video.paused || this.video.ended) {
          this.looping = false;
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    showState() {
      const paused = this.video.paused;
      this.playButton.replaceChildren(icon(paused ? "play" : "pause"));
      this.playButton.setAttribute("aria-label", tr(paused ? "Play" : "Pause"));
      const muted = this.video.muted;
      this.soundButton.replaceChildren(icon(muted ? "muted" : "sound"));
      this.soundButton.setAttribute("aria-label", tr(muted ? "Turn the sound on" : "Turn the sound off"));
    }

    play() {
      this.wantsPlay = true;
      this.video.play().catch(() => { this.wantsPlay = false; this.showState(); });
    }

    pause() {
      this.wantsPlay = false;
      this.video.pause();
      this.showState();
    }
  }

  const hero = new HeroPlayer();
  hero.select("film");

  /* Compare player for the eval example */
  class ComparePlayer {
    constructor(root) {
      this.root = root;
      this.wantsPlay = false;
      this.visible = false;
      this.view = "split";
      this.wipe = 0.5;
      this.clip = null;
      this.pendingSeek = null;
      this.build();
      new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        if (this.visible && this.wantsPlay) this.video.play().catch(() => {});
        else if (!this.visible && !this.video.paused) this.video.pause();
      }, { threshold: 0.2 }).observe(this.node);
      new ResizeObserver(() => this.layout()).observe(this.node);
      onLanguage.push(() => {
        this.layout();
        this.showPaused(this.video.paused);
      });
    }

    build() {
      this.video = el("video", { muted: "", playsinline: "", loop: "", preload: "metadata" });
      this.video.muted = true;
      this.canvas = el("canvas", { hidden: "" });
      this.ctx = this.canvas.getContext("2d");
      this.wipeHandle = bind(el("button", {
        class: "wipe", type: "button", role: "slider", hidden: "",
        "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "50",
      }, icon("chevrons")), "aria-label", "Wipe position");
      this.bigPlay = bind(el("button", { class: "player__big", type: "button" }, icon("play")), "aria-label", "Play");
      this.message = bind(el("div", { class: "player__msg", hidden: "" }), null, "This clip could not be loaded. Check your connection and reload the page.");
      this.screen = el("div", { class: "player__screen" },
        this.video, this.canvas, this.wipeHandle,
        bind(el("span", { class: "player__tag player__tag--a" }), null, "Original", "label-original"),
        bind(el("span", { class: "player__tag player__tag--b" }), null, "Recreation", "label-recreation"),
        this.bigPlay, this.message);
      this.playButton = el("button", { class: "icon-btn", type: "button" }, icon("play"));
      this.time = el("div", { class: "player__time", role: "timer" });
      const splitButton = el("button", { type: "button", "aria-pressed": "true", onclick: (event) => {
        this.view = "split";
        setPressed(views, event.currentTarget);
        this.layout();
      } });
      const wipeButton = bind(el("button", { type: "button", "aria-pressed": "false", onclick: (event) => {
        this.view = "wipe";
        setPressed(views, event.currentTarget);
        this.layout();
      } }), null, "Wipe");
      const views = [splitButton, wipeButton];
      this.splitButton = splitButton;
      this.seekInput = bind(el("input", { class: "scrub", type: "range", min: "0", max: "1", step: "0.05", value: "0",
        oninput: () => this.seek(Number(this.seekInput.value)) }), "aria-label", "Seek through the recording");
      this.bar = el("div", { class: "player__bar" },
        this.playButton,
        this.time,
        this.seekInput,
        bind(el("div", { class: "seg", role: "group" }, ...views), "aria-label", "View"));
      this.node = el("div", { class: "player", "data-view": "split" }, this.screen, this.bar);
      this.root.append(this.node);

      const toggle = () => (this.video.paused ? this.play() : this.pause());
      this.playButton.addEventListener("click", toggle);
      this.bigPlay.addEventListener("click", (event) => { event.stopPropagation(); this.play(); });
      this.video.addEventListener("click", toggle);
      this.video.addEventListener("play", () => { this.showPaused(false); this.loop(); });
      this.video.addEventListener("pause", () => this.showPaused(true));
      this.video.addEventListener("seeked", () => this.sync());
      this.video.addEventListener("timeupdate", () => this.sync());
      this.video.addEventListener("loadeddata", () => {
        this.message.hidden = true;
        if (this.pendingSeek !== null) {
          this.video.currentTime = this.pendingSeek;
          this.pendingSeek = null;
        }
        this.sync();
        if (this.wantsPlay && this.visible) this.video.play().catch(() => {});
      });
      this.video.addEventListener("error", () => { if (this.video.getAttribute("src")) this.message.hidden = false; });
      this.bindWipe();
    }

    bindWipe() {
      const setWipe = (value) => {
        this.wipe = Math.min(1, Math.max(0, value));
        this.wipeHandle.style.left = `${this.wipe * 100}%`;
        this.wipeHandle.setAttribute("aria-valuenow", String(Math.round(this.wipe * 100)));
        this.draw();
      };
      this.setWipe = setWipe;
      const move = (event) => {
        const box = this.screen.getBoundingClientRect();
        setWipe((event.clientX - box.left) / box.width);
      };
      this.screen.addEventListener("pointerdown", (event) => {
        if (this.mode !== "wipe" || this.bigPlay.contains(event.target)) return;
        this.screen.setPointerCapture(event.pointerId);
        move(event);
      });
      this.screen.addEventListener("pointermove", (event) => {
        if (this.screen.hasPointerCapture(event.pointerId)) move(event);
      });
      this.screen.addEventListener("pointerup", (event) => {
        if (this.screen.hasPointerCapture(event.pointerId)) this.screen.releasePointerCapture(event.pointerId);
      });
      this.wipeHandle.addEventListener("keydown", (event) => {
        const delta = { ArrowLeft: -0.05, ArrowRight: 0.05 }[event.key];
        if (delta) {
          event.preventDefault();
          setWipe(this.wipe + delta);
        }
      });
    }

    duration() {
      return this.clip ? this.clip.duration : 0;
    }

    load(clip, { play = false, at = null } = {}) {
      this.clip = clip;
      this.wantsPlay = play;
      this.pendingSeek = at;
      this.message.hidden = true;
      this.video.poster = clip.poster;
      this.video.src = clip.src;
      this.video.load();
      this.seekInput.max = String(clip.duration);
      this.showPaused(true);
      this.layout();
      this.sync();
    }

    layout() {
      const narrow = this.node.clientWidth < 560;
      this.splitButton.textContent = tr(narrow ? "Stacked" : "Side by side");
      const mode = this.view === "wipe" ? "wipe" : narrow ? "stack" : "split";
      this.mode = mode;
      this.node.dataset.view = mode;
      this.canvas.hidden = mode === "split";
      this.wipeHandle.hidden = mode !== "wipe";
      if (mode !== "split" && this.video.preload !== "auto") this.video.preload = "auto";
      this.setWipe(this.wipe);
      this.draw();
    }

    draw() {
      const { video, ctx, canvas, mode } = this;
      if (mode === "split" || video.readyState < 2 || !video.videoWidth) return;
      const W = video.videoWidth / 2;
      const H = video.videoHeight;
      if (mode === "wipe") {
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        const x = Math.round(W * this.wipe);
        if (x > 0) ctx.drawImage(video, 0, 0, x, H, 0, 0, x, H);
        if (x < W) ctx.drawImage(video, W + x, 0, W - x, H, x, 0, W - x, H);
      } else {
        if (canvas.width !== W || canvas.height !== H * 2) { canvas.width = W; canvas.height = H * 2; }
        ctx.drawImage(video, 0, 0, W, H, 0, 0, W, H);
        ctx.drawImage(video, W, 0, W, H, 0, H, W, H);
      }
    }

    sync() {
      if (!this.clip) return;
      const t = Math.min(this.video.currentTime || 0, this.duration());
      this.time.replaceChildren(el("b", { text: clock(t) }), ` / ${clock(this.duration())}`);
      this.seekInput.value = String(t);
      this.seekInput.style.setProperty("--pct", `${(t / this.duration()) * 100}%`);
      this.draw();
      this.onSync?.();
    }

    loop() {
      if (this.looping) return;
      this.looping = true;
      const tick = () => {
        this.sync();
        if (this.video.paused || this.video.ended) {
          this.looping = false;
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    showPaused(paused) {
      this.playButton.replaceChildren(icon(paused ? "play" : "pause"));
      this.playButton.setAttribute("aria-label", tr(paused ? "Play" : "Pause"));
      this.bigPlay.hidden = !paused || this.wantsPlay;
    }

    play() {
      this.wantsPlay = true;
      this.bigPlay.hidden = true;
      this.video.play().catch(() => { this.wantsPlay = false; this.showPaused(true); });
    }

    pause() {
      this.wantsPlay = false;
      this.video.pause();
      this.showPaused(true);
    }

    seek(t) {
      if (this.video.readyState >= 1) this.video.currentTime = Math.min(Math.max(0, t), this.duration() - 0.01);
      else this.pendingSeek = t;
      this.sync();
    }
  }

  /* Game cards: one clip drawn onto the card's two frames, original on the left and recreation on the right. Each plays while it is in view. */
  const startReel = (root, clips) => {
    const contexts = [...root.querySelectorAll(".game__media canvas")].map((canvas) => canvas.getContext("2d"));
    const button = $(".game__play", root);
    const video = el("video", { muted: "", playsinline: "", preload: "none", class: "media-source", "aria-hidden": "true", tabindex: "-1" });
    video.muted = true;
    root.append(video);
    let index = 0;
    let wanted = !reducedMotion;
    let looping = false;
    const draw = () => {
      if (video.readyState < 2 || !video.videoWidth) return;
      const width = video.videoWidth / 2;
      const height = video.videoHeight;
      contexts.forEach((context, side) => {
        const { canvas } = context;
        if (canvas.width !== Math.round(width) || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        context.drawImage(video, side * width, 0, width, height, 0, 0, width, height);
        canvas.classList.add("is-live");
      });
    };
    const loop = () => {
      draw();
      if (video.paused || video.ended) {
        looping = false;
        return;
      }
      requestAnimationFrame(loop);
    };
    const showState = () => {
      button.replaceChildren(icon(video.paused ? "play" : "pause"));
      button.setAttribute("aria-label", tr(video.paused ? "Play" : "Pause"));
    };
    onLanguage.push(showState);
    const play = () => {
      if (!video.getAttribute("src")) video.src = clips[index].src;
      video.play().catch(() => {});
    };
    video.addEventListener("play", () => {
      showState();
      if (!looping) {
        looping = true;
        requestAnimationFrame(loop);
      }
    });
    video.addEventListener("pause", showState);
    video.addEventListener("loadeddata", draw);
    video.addEventListener("ended", () => {
      index = (index + 1) % clips.length;
      video.src = clips[index].src;
      play();
    });
    button.addEventListener("click", () => {
      wanted = video.paused;
      if (wanted) play();
      else video.pause();
    });
    showState();
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && wanted) play();
      else video.pause();
    }, { threshold: 0.3 }).observe(root);
  };
  /* A card's pair opens its game in the hero: the grid says which games there are, the hero is where to look closely. */
  const opensInHero = (root, id) => {
    const button = el("button", { class: "game__open", type: "button", onclick: () => {
      hero.select(id);
      hero.play();
      scrollTo({ top: 0 });
      hero.playButton.focus({ preventScroll: true });
    } });
    const label = () => {
      const text = fill(tr("Watch {game} in the large player"), { game: $("h3", root).textContent });
      button.setAttribute("aria-label", text);
      button.title = text;
    };
    label();
    onLanguage.push(label);
    $(".game__media", root).append(button);
  };
  for (const [card, id] of [["elden", "elden"], ["gta", "gta"], ["nier", "nier"], ["odyssey", "odyssey"], ["wukong", "wukong"], ["sekiro", "sekiro"], ["sf6", "sf6"], ["celeste-card", "celeste"], ["pvz", "pvz"]]) {
    opensInHero($(`#${card}`), id);
  }
  startReel($("#elden"), [{ src: "media/elden/demo.mp4" }]);
  startReel($("#gta"), [{ src: "media/gta/demo.mp4" }]);
  startReel($("#celeste-card"), [celesteClip("ckpt0-wavedash")]);
  startReel($("#sf6"), [sf6Clip("04"), sf6Clip("01")]);
  startReel($("#odyssey"), [{ src: "media/odyssey/demo.mp4" }]);
  startReel($("#wukong"), [{ src: "media/wukong/demo.mp4" }]);
  startReel($("#nier"), [{ src: "media/nier/demo.mp4" }]);
  startReel($("#sekiro"), [{ src: "media/sekiro/demo.mp4" }]);
  startReel($("#pvz"), [{ src: "media/pvz/demo.mp4" }]);

  const outcomes = (clip) => clip.verdicts.filter((verdict) => verdict.focus === "Outcome");
  const passes = (verdicts) => verdicts.filter((verdict) => verdict.v === "pass").length;
  const renderEval = () => {
    $("#celeste-eval").textContent = fill(tr("{checks} judge checks across {recordings} same-key recordings."), DATA.counts);
  };
  renderEval();
  onLanguage.push(renderEval);

  /* Judge reasons name times in free text; turn the unambiguous ones into seek links. */
  const TIME = /\b(at|around|by|near|until|through|from|between|after|before)?\s?(\d{1,3}\.\d{1,2})(?:\s?(?:–|-|to|and)\s?(\d{1,3}\.\d{1,2}))?(\s?(?:seconds?|s)\b)?/g;
  const TIME_ZH = /()(\d{1,3}\.\d{1,2})(?:\s?(?:–|-|到|至|和)\s?(\d{1,3}\.\d{1,2}))?(\s?秒)/g;
  const showMoment = (player, time) => {
    player.pause();
    player.seek(time);
    const box = player.screen.getBoundingClientRect();
    if (box.bottom < 120 || box.top > innerHeight - 120) player.node.scrollIntoView({ block: "center" });
  };
  const seekLink = (label, time, player) => el("button", {
    class: "time-link", type: "button", text: label, "aria-label": fill(tr("Seek to {s} seconds"), { s: time }),
    onclick: () => showMoment(player, time),
  });
  const renderReason = (text, clip, player) => {
    const parts = [];
    let cursor = 0;
    for (const match of text.matchAll(lang === "zh" ? TIME_ZH : TIME)) {
      const [whole, prefix, first, , unit] = match;
      const before = text.slice(Math.max(0, match.index - 14), match.index).toLowerCase();
      if (!(prefix || unit) || /(within|roughly|offset of|interval of|about|approximately)\s*$/.test(before)) continue;
      const time = parseFloat(first);
      if (time >= clip.duration) continue;
      const start = match.index + (prefix ? prefix.length + 1 : whole.length - whole.trimStart().length);
      parts.push(text.slice(cursor, start));
      parts.push(seekLink(text.slice(start, match.index + whole.length).trim(), time, player));
      cursor = match.index + whole.length;
    }
    parts.push(text.slice(cursor));
    return parts;
  };

  const renderTally = (box, clip) => {
    const checks = outcomes(clip);
    box.textContent = fill(tr("{pass} of {total} outcome checks pass"), { pass: passes(checks), total: checks.length });
    /* The list under it shows failures too, so the headline says how many of all the checks pass. */
    box.append(el("small", { text: fill(tr("{pass} of all {total} checks pass"), { pass: passes(clip.verdicts), total: clip.verdicts.length }) }));
    if (clip.group === "hidden") box.append(el("small", { text: tr("The agent never saw this one.") }));
  };

  /* The eval example: a recording the agent never saw, with every one of the judge's checks, passes and failures, in the order they happen.
     Each folds open on its reason, and the current one follows playback. Checks whose reason names no time come last.
     The checks fill one list per column, so a reason that folds open lengthens its own column and moves nothing in the others. */
  const WIDE = matchMedia("(min-width: 1360px)");
  const MEDIUM = matchMedia("(min-width: 900px)");
  const exampleClip = celesteClip("ckpt0-berry");
  const examplePlayer = new ComparePlayer($("#example-player"));
  const exampleChecks = exampleClip.verdicts
    .map((verdict) => ({ verdict, at: parseFloat(verdict.r.match(/\d+\.\d+/)?.[0]) || null }))
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || (b.verdict.focus === "Outcome") - (a.verdict.focus === "Outcome"));
  const timedChecks = exampleChecks.filter(({ at }) => at !== null);
  const openChecks = new Set();
  let exampleNow = Math.max(0, exampleChecks.findIndex(({ verdict }) => verdict.title === "Berry contact"));
  const showExampleNow = () => {
    document.querySelectorAll("#example-checks summary").forEach((summary, index) => {
      if (index === exampleNow) summary.setAttribute("aria-current", "true");
      else summary.removeAttribute("aria-current");
    });
  };
  const followExample = () => {
    const t = examplePlayer.video.currentTime + 0.05;
    const moment = timedChecks.findLast(({ at }) => at <= t) ?? timedChecks[0];
    if (exampleChecks[exampleNow].at === moment.at) return;
    exampleNow = exampleChecks.findIndex(({ at }) => at === moment.at);
    showExampleNow();
  };
  const renderExample = () => {
    renderTally($("#example-tally"), exampleClip);
    const rows = exampleChecks.map(({ verdict, at }, index) => el("li", {},
      el("details", {
        class: "check",
        ontoggle: (event) => (event.currentTarget.open ? openChecks.add(verdict.title) : openChecks.delete(verdict.title)),
        ...(openChecks.has(verdict.title) ? { open: "" } : {}),
      },
      el("summary", { onclick: (event) => {
        if (event.currentTarget.parentElement.open || at === null) return;
        exampleNow = index;
        showExampleNow();
        examplePlayer.pause();
        examplePlayer.seek(at);
      } },
      el("span", { class: "verdict__chip", "data-v": verdict.v, text: tr(verdict.v) }),
      el("span", { class: "check__name" }, el("b", { text: tr(verdict.title, `check:${verdict.title}`) }), el("small", { text: tr(verdict.focus) })),
      el("span", { class: "check__at", text: at === null ? "" : clock(at) }),
      icon("chevron")),
      el("div", { class: "check__why" }, el("b", { text: tr("Judge: ") }), ...renderReason(tr(verdict.r, `why:${verdict.title}`), exampleClip, examplePlayer)))));
    const columns = WIDE.matches ? 3 : MEDIUM.matches ? 2 : 1;
    const each = Math.ceil(rows.length / columns);
    $("#example-checks").replaceChildren(...Array.from({ length: columns }, (_, column) =>
      el("ol", { start: String(column * each + 1) }, ...rows.slice(column * each, (column + 1) * each))));
    showExampleNow();
    $("#example-note").textContent = tr("Outcome: did the same thing happen? Visual: does it look the same? The agent draws its own art.");
  };
  renderExample();
  onLanguage.push(renderExample);
  WIDE.addEventListener("change", renderExample);
  MEDIUM.addEventListener("change", renderExample);
  examplePlayer.onSync = () => { if (!examplePlayer.video.paused) followExample(); };
  examplePlayer.video.addEventListener("seeked", followExample);
  examplePlayer.load(exampleClip, { play: !reducedMotion });
})();
