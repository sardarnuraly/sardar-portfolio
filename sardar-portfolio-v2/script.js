document.getElementById("year").textContent = new Date().getFullYear();

const themeToggle = document.getElementById("theme-toggle");
const savedTheme = localStorage.getItem("theme");
const initialTheme = savedTheme || "light";

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  themeColor?.setAttribute("content", theme === "dark" ? "#141414" : "#ffffff");
  themeToggle.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  themeToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  themeToggle.querySelector("img").src = theme === "dark" ? "images/sun.png" : "images/moon.png";
}

applyTheme(initialTheme);
themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme);
  localStorage.setItem("theme", nextTheme);
});

const languageToggle = document.getElementById("language-toggle");
const initialLanguage = localStorage.getItem("language") === "ru" ? "ru" : "en";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

const list = document.getElementById("works-list");
let trackButtons = [];

function getWorkTitle(work, language) {
  return work.title;
}

function renderWorks(language) {
  list.innerHTML = works.map((work, index) => {
    const category = language === "ru"
      ? workCategoryTranslations.ru[work.category] || work.category
      : work.category;
    return `
      <button class="work-item work-info" type="button" data-index="${index}" aria-label="${language === "ru" ? "Воспроизвести" : "Play"} ${escapeHtml(work.title)}">
        <div class="work-info-content">
          <h3>${escapeHtml(work.title)}</h3>
          <p>${escapeHtml(category)}</p>
        </div>
      </button>
    `;
  }).join("");
  trackButtons = [...document.querySelectorAll(".work-info")];
  trackButtons.forEach((button) => {
    button.addEventListener("click", () => selectAndPlay(Number(button.dataset.index)));
  });
}

function applyLanguage(language) {
  document.documentElement.lang = language === "ru" ? "ru" : "en";
  languageToggle.textContent = language === "ru" ? "EN" : "RU";
  languageToggle.setAttribute("aria-label", language === "ru" ? "Switch to English" : "Switch to Russian");

  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const key = element.dataset.i18n;
    if (translations[language][key]) {
      if (key.endsWith("Title") || key === "worksAside") {
        element.innerHTML = translations[language][key];
      } else {
        element.textContent = translations[language][key];
      }
    }
  });

  renderWorks(language);

  const testimonialCards = document.querySelectorAll(".testimonials-grid blockquote");
  if (testimonialCards.length) {
    testimonialCards.forEach((card, index) => {
      if (language === "ru" && testimonialTranslations.ru[index]) {
        card.querySelector(":scope > p").textContent = `«${testimonialTranslations.ru[index][0]}»`;
        card.querySelector("strong").textContent = testimonialTranslations.ru[index][1];
        card.querySelector("footer span:last-child").textContent = testimonialTranslations.ru[index][2];
      } else if (language === "en" && typeof testimonials !== "undefined" && testimonials[index]) {
        card.querySelector(":scope > p").textContent = `“${testimonials[index].quote}”`;
        card.querySelector("strong").textContent = testimonials[index].name;
        card.querySelector("footer span:last-child").textContent = testimonials[index].role;
      }
    });
  }

}

applyLanguage(initialLanguage);
languageToggle.addEventListener("click", () => {
  const nextLanguage = document.documentElement.lang === "ru" ? "en" : "ru";
  localStorage.setItem("language", nextLanguage);
  applyLanguage(nextLanguage);
});

const audio = new Audio();
audio.preload = "metadata";
let activeIndex = null;
let playbackRequest = 0;

const playButton = document.getElementById("shared-play");
const playerTitle = document.getElementById("shared-player-title");
const progress = document.getElementById("shared-progress");
const waveformCanvas = progress.querySelector("canvas");
const waveformContext = waveformCanvas.getContext("2d");
let waveformPeaks = [];
let waveformProgress = 0;
const current = document.getElementById("shared-current");
const duration = document.getElementById("shared-duration");
const volume = document.getElementById("shared-volume");
const volumeIcon = document.getElementById("shared-volume-icon");
function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function syncTrackButtons() {
  trackButtons.forEach((button, index) => {
    button.classList.toggle("active", index === activeIndex && !audio.paused);
    button.setAttribute("aria-pressed", index === activeIndex && !audio.paused ? "true" : "false");
  });
}

function drawWaveform(progressPercent = waveformProgress) {
  const rect = progress.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const dpr = window.devicePixelRatio || 1;
  waveformCanvas.width = Math.round(rect.width * dpr);
  waveformCanvas.height = Math.round(rect.height * dpr);
  waveformContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  waveformContext.clearRect(0, 0, rect.width, rect.height);

  const styles = getComputedStyle(document.documentElement);
  const activeColor = styles.getPropertyValue("--accent").trim() || "#c36a78";
  const inactiveColor = styles.getPropertyValue("--muted").trim() || "#aaa";
  const barCount = 256;
  const gap = rect.width < 500 ? 0.5 : 0.75;
  const barWidth = (rect.width - gap * (barCount - 1)) / barCount;
  const center = rect.height / 2;

  for (let index = 0; index < barCount; index++) {
    const peak = waveformPeaks[index] || 0.12;
    const barHeight = Math.max(2, peak * (rect.height - 4));
    const x = index * (barWidth + gap);
    waveformContext.fillStyle = (index / barCount) * 100 <= progressPercent ? activeColor : inactiveColor;
    waveformContext.globalAlpha = waveformPeaks[index] ? 0.9 : 0.35;
    waveformContext.fillRect(x, center - barHeight / 2, barWidth, barHeight);
  }
  waveformContext.globalAlpha = 1;
}

async function selectAndPlay(index) {
  if (activeIndex === index) {
    if (audio.paused) {
      const request = ++playbackRequest;
      try {
        await audio.play();
      } catch (error) {
        if (request !== playbackRequest) return;
        if (error.name === "NotAllowedError") return;
      }
    } else {
      audio.pause();
    }
  } else {
    const request = ++playbackRequest;
    activeIndex = index;
    const work = works[index];
    audio.pause();
    audio.src = encodeURI(work.audio);
    audio.load();
    waveformPeaks = waveformData[work.audio] || [];
    waveformProgress = 0;
    drawWaveform();
    playerTitle.textContent = getWorkTitle(work, document.documentElement.lang).toUpperCase();
    current.textContent = "0:00";
    duration.textContent = "0:00";
    try {
      await audio.play();
    } catch (error) {
      if (request !== playbackRequest) return;
      if (error.name === "AbortError" || error.name === "NotAllowedError") return;
    }
  }
  playButton.classList.toggle("is-playing", !audio.paused);
  syncTrackButtons();
  playButton.setAttribute("aria-label", audio.paused ? "Play selected composition" : "Pause selected composition");
}

playButton.addEventListener("click", () => {
  if (activeIndex === null && works.length) {
    selectAndPlay(0);
  } else if (activeIndex !== null) {
    selectAndPlay(activeIndex);
  }
});

audio.addEventListener("loadedmetadata", () => duration.textContent = formatTime(audio.duration));
audio.addEventListener("timeupdate", () => {
  current.textContent = formatTime(audio.currentTime);
  waveformProgress = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
  drawWaveform(waveformProgress);
  progress.setAttribute("aria-valuenow", String(Math.round(waveformProgress)));
});
audio.addEventListener("play", () => {
  playButton.classList.add("is-playing");
  syncTrackButtons();
});
audio.addEventListener("pause", () => {
  playButton.classList.remove("is-playing");
  syncTrackButtons();
});
let audioErrorTimer = null;
audio.addEventListener("error", () => {
  clearTimeout(audioErrorTimer);
  audioErrorTimer = setTimeout(() => {
    if (activeIndex === null || audio.error?.code !== MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) return;
    const work = works[activeIndex];
    if (!work || !audio.currentSrc.endsWith(encodeURI(work.audio))) return;
    alert(`Audio file not found: ${work.audio}. Check the filename in works.js and the audio folder.`);
  }, 300);
});
audio.addEventListener("ended", () => {
  playButton.classList.remove("is-playing");
  waveformProgress = 0;
  drawWaveform();
  syncTrackButtons();
});

let isProgressDragging = false;

function seekFromPointer(event) {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  const rect = progress.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  audio.currentTime = ratio * audio.duration;
  waveformProgress = ratio * 100;
  drawWaveform(waveformProgress);
  current.textContent = formatTime(audio.currentTime);
  progress.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
}

progress.addEventListener("pointerdown", (event) => {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  isProgressDragging = true;
  progress.setPointerCapture(event.pointerId);
  seekFromPointer(event);
});

progress.addEventListener("pointermove", (event) => {
  if (isProgressDragging) seekFromPointer(event);
});

progress.addEventListener("pointerup", (event) => {
  if (!isProgressDragging) return;
  seekFromPointer(event);
  isProgressDragging = false;
  if (progress.hasPointerCapture(event.pointerId)) {
    progress.releasePointerCapture(event.pointerId);
  }
});

progress.addEventListener("pointercancel", () => {
  isProgressDragging = false;
});

progress.addEventListener("keydown", (event) => {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const step = event.shiftKey ? 10 : 5;
  const direction = event.key === "ArrowRight" ? 1 : -1;
  audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + direction * step));
});

volume.addEventListener("input", () => {
  audio.volume = Number(volume.value) / 100;
  const isMuted = volume.value === "0";
  volumeIcon.classList.toggle("is-muted", isMuted);
});

const volumeControl = volume.closest(".volume-control");
let volumeHideTimer;

function showVolumeControl() {
  clearTimeout(volumeHideTimer);
  volumeControl.classList.add("is-visible");
}

function hideVolumeControl(delay = 300) {
  clearTimeout(volumeHideTimer);
  volumeHideTimer = setTimeout(() => {
    volumeControl.classList.remove("is-visible");
  }, delay);
}

volumeIcon.addEventListener("mouseenter", showVolumeControl);
volumeIcon.addEventListener("mouseleave", () => hideVolumeControl());
volume.addEventListener("mouseenter", showVolumeControl);
volume.addEventListener("mouseleave", () => hideVolumeControl());
volumeControl.addEventListener("focusin", showVolumeControl);
volumeControl.addEventListener("focusout", () => hideVolumeControl());

let progressExpandTimer;

function expandProgress() {
  clearTimeout(progressExpandTimer);
  progress.classList.add("is-expanded");
}

function collapseProgress(delay = 300) {
  clearTimeout(progressExpandTimer);
  progressExpandTimer = setTimeout(() => {
    progress.classList.remove("is-expanded");
  }, delay);
}

progress.addEventListener("mouseenter", expandProgress);
progress.addEventListener("mouseleave", () => collapseProgress());
progress.addEventListener("focusin", expandProgress);
progress.addEventListener("focusout", () => collapseProgress());
new ResizeObserver(() => drawWaveform()).observe(progress);

const testimonialTrack = document.getElementById("testimonials-track");
const testimonialDots = document.getElementById("testimonial-dots");
let testimonialIndex = 0;

if (testimonialTrack && testimonialDots && typeof testimonials !== "undefined") {
  const language = document.documentElement.lang || "en";
  testimonialTrack.innerHTML = testimonials.map((testimonial, index) => `
    <blockquote>
      <p>“${escapeHtml(language === "ru" ? testimonialTranslations.ru[index][0] : testimonial.quote)}”</p>
      <footer><strong>${escapeHtml(language === "ru" ? testimonialTranslations.ru[index][1] : testimonial.name)}</strong><span class="testimonial-divider" aria-hidden="true">•</span><span>${escapeHtml(language === "ru" ? testimonialTranslations.ru[index][2] : testimonial.role)}</span></footer>
    </blockquote>
  `).join("");

  testimonialDots.innerHTML = testimonials.map((_, index) => `
    <button type="button" class="testimonial-dot" data-index="${index}" aria-label="Show testimonial ${index + 1}"></button>
  `).join("");

  const testimonialCards = [...testimonialTrack.querySelectorAll("blockquote")];
  const dotButtons = [...testimonialDots.querySelectorAll(".testimonial-dot")];

  function showTestimonial(index) {
    testimonialIndex = (index + testimonials.length) % testimonials.length;
    testimonialCards.forEach((card, cardIndex) => {
      card.hidden = cardIndex !== testimonialIndex;
      if (cardIndex === testimonialIndex) {
        card.classList.remove("testimonial-entering");
        void card.offsetWidth;
        card.classList.add("testimonial-entering");
      } else {
        card.classList.remove("testimonial-entering");
      }
    });
    dotButtons.forEach((dot, dotIndex) => {
      dot.classList.toggle("active", dotIndex === testimonialIndex);
      dot.setAttribute("aria-current", dotIndex === testimonialIndex ? "true" : "false");
    });
  }

  document.querySelector(".testimonial-prev")?.addEventListener("click", () => showTestimonial(testimonialIndex - 1));
  document.querySelector(".testimonial-next")?.addEventListener("click", () => showTestimonial(testimonialIndex + 1));
  dotButtons.forEach((dot) => {
    dot.addEventListener("click", () => showTestimonial(Number(dot.dataset.index)));
  });

  showTestimonial(0);

  if (testimonials.length > 1) {
    let testimonialTimer = setInterval(() => showTestimonial(testimonialIndex + 1), 5000);
    const carousel = document.querySelector(".testimonial-carousel");
    carousel?.addEventListener("mouseenter", () => clearInterval(testimonialTimer));
    carousel?.addEventListener("mouseleave", () => {
      clearInterval(testimonialTimer);
      testimonialTimer = setInterval(() => showTestimonial(testimonialIndex + 1), 5000);
    });
  }
}
