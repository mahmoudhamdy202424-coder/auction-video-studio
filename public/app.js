const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const app = $("#app");

const SCENE_TYPES = {
  hook: "افتتاحية لافتة (رقم كبير)",
  title: "عنوان / الموقع",
  stat: "رقم (المساحة)",
  features: "مميزات / شارات",
  image: "صورة مع عبارة",
  location: "خريطة المعالم",
  brand: "اسم المزاد والجهات",
  schedule: "مواعيد المزاد",
  contact: "التواصل",
};
const STATUS = {
  uploaded: "تم الرفع",
  extracting: "استخراج الصور",
  analyzing: "تحليل وكتابة السيناريو",
  ready: "جاهز للمراجعة",
  voicing: "التعليق الصوتي",
  rendering: "إنتاج الفيديو",
  done: "الفيديو جاهز",
  error: "خطأ",
};
const STEPS = [
  ["extracting", "استخراج الصور والنصوص"],
  ["analyzing", "التحليل وكتابة السيناريو"],
  ["ready", "المراجعة"],
  ["voicing", "التعليق الصوتي"],
  ["rendering", "إنتاج الفيديو"],
];
const LANDMARK_KINDS = ["road", "metro", "mosque", "mall", "tower", "school", "hospital", "park", "project", "other"];

let config = { claude: false, edgeVoices: [] };
let state = null; // current project
let pollTimer = null;
let dirty = false;

async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  if (res.status === 401) {
    location.href = "/login";
    throw new Error("سجّل الدخول أولًا");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
/** Sends a file in 1 MB pieces (some proxies refuse large uploads) and returns its uploadId. */
async function sendFile(file, onProgress) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  const CHUNK = 1024 * 1024;
  const total = Math.max(1, Math.ceil(file.size / CHUNK));
  for (let i = 0; i < total; i++) {
    await api("/api/uploads", {
      method: "POST",
      headers: { "content-type": "application/octet-stream", "x-upload-id": id, "x-chunk-index": String(i) },
      body: file.slice(i * CHUNK, (i + 1) * CHUNK),
    });
    onProgress?.(Math.round(((i + 1) / total) * 100));
  }
  return id;
}

/** FormData where the file field is replaced by a chunked upload reference */
async function withUploadedFile(fd, field, file, onProgress) {
  fd.delete(field);
  fd.append("uploadId", await sendFile(file, onProgress));
  fd.append("fileName", file.name);
  return fd;
}

const jsonOpts = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fileUrl = (img) => `/files/${state.id}/images/${img.thumb}`;

/* ------------------------------ routing ------------------------------ */

window.addEventListener("hashchange", route);
async function route() {
  clearTimeout(pollTimer);
  const m = location.hash.match(/^#\/p\/([a-f0-9]+)/);
  if (m) return showProject(m[1]);
  showHome();
}

/* ------------------------------ home ------------------------------ */

async function showHome() {
  state = null;
  app.replaceChildren($("#tpl-home").content.cloneNode(true));
  $("#no-key").hidden = config.claude;
  if (config.aiName) $(".ai-name").textContent = config.aiName;
  const form = $("#upload-form");
  const drop = $("#drop");
  const input = $('input[name="pdf"]', form);
  const showName = () => ($(".drop-file", drop).textContent = input.files[0]?.name || "");
  input.addEventListener("change", showName);
  ["dragenter", "dragover"].forEach((e) => drop.addEventListener(e, (ev) => (ev.preventDefault(), drop.classList.add("over"))));
  ["dragleave", "drop"].forEach((e) => drop.addEventListener(e, () => drop.classList.remove("over")));
  drop.addEventListener("drop", (ev) => {
    ev.preventDefault();
    if (ev.dataTransfer.files[0]) {
      input.files = ev.dataTransfer.files;
      showName();
    }
  });
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("button[type=submit]", form);
    btn.disabled = true;
    btn.textContent = "جاري الرفع...";
    try {
      const fd = new FormData(form);
      const pdf = input.files[0];
      if (pdf) await withUploadedFile(fd, "pdf", pdf, (pct) => (btn.textContent = `جاري الرفع ${pct}%`));
      const { id } = await api("/api/projects", { method: "POST", body: fd });
      location.hash = `#/p/${id}`;
    } catch (e) {
      alert(e.message);
      btn.disabled = false;
      btn.textContent = "ابدأ";
    }
  });
  const list = await api("/api/projects").catch(() => []);
  if (list.length) {
    $("#projects").innerHTML = list
      .map(
        (p) => `<a class="project" href="#/p/${p.id}"><b>${esc(p.name)}</b>
        <span class="muted">${new Date(p.createdAt).toLocaleString("ar-EG")} · ${STATUS[p.status] || p.status}</span></a>`,
      )
      .join("");
  }
}

/* ------------------------------ project ------------------------------ */

async function showProject(id) {
  app.replaceChildren($("#tpl-project").content.cloneNode(true));
  dirty = false;
  bindProjectActions();
  await refresh(id, true);
}

async function refresh(id, first = false) {
  let p;
  try {
    p = await api(`/api/projects/${id}`);
  } catch (e) {
    app.innerHTML = `<div class="card error">${esc(e.message)}</div>`;
    return;
  }
  const prevStatus = state?.status;
  const prevVideo = state?.video;
  state = p;
  renderStatus();
  const settled = !p.busy && ["ready", "done", "error"].includes(p.status);
  if (settled && p.analysis && (first || (prevStatus !== p.status && !dirty))) renderEditor();
  if (p.video && p.video !== prevVideo) {
    renderVideo();
    if (!first) $("#video-card").scrollIntoView({ behavior: "smooth" });
  }
  if (!settled) pollTimer = setTimeout(() => refresh(id), 1500);
}

function renderStatus() {
  const p = state;
  $("#p-name").textContent = p.name;
  const badge = $("#p-status");
  badge.textContent = STATUS[p.status] || p.status;
  badge.className = "badge " + (p.status === "done" || p.status === "ready" ? "ok" : p.status === "error" ? "err" : "");
  const order = STEPS.map((s) => s[0]);
  const cur = p.status === "done" ? order.length : order.indexOf(p.status);
  $("#steps").innerHTML = STEPS.map(([k, label], i) => {
    const cls = i < cur || p.status === "done" ? "done" : i === cur ? "active" : "";
    return `<div class="step ${cls}">${i < cur || p.status === "done" ? "✓ " : ""}${label}</div>`;
  }).join("");
  const pct = p.status === "done" ? 100 : p.status === "voicing" || p.status === "rendering" ? Math.round(p.progress * 100) : p.busy ? 35 : 100;
  $("#p-bar").style.width = pct + "%";
  $("#p-msg").textContent = p.message + (p.status === "rendering" || p.status === "voicing" ? ` (${pct}%)` : "");
  $("#p-error").hidden = !p.error;
  $("#p-error").textContent = p.error || "";
  $("#p-error-actions").hidden = !(p.status === "error" && !p.analysis);
  $$("[data-act=render], [data-act=reanalyze], [data-act=save]").forEach((b) => (b.disabled = p.busy));
}

function renderVideo() {
  if (!state.video) return;
  $("#video-card").hidden = false;
  const src = `/files/${state.id}/${state.video}`;
  $("#video").src = src;
  $("#download").href = src;
  $("#download").setAttribute("download", `${state.name}.mp4`);
}

/* ------------------------------ editor ------------------------------ */

const AUCTION_FIELDS = [
  ["auctionName", "اسم المزاد"],
  ["propertyType", "نوع العقار"],
  ["city", "المدينة"],
  ["district", "الحي"],
  ["totalArea", "المساحة"],
  ["areaUnit", "وحدة المساحة"],
  ["platform", "منصة المزاد"],
  ["organizer", "الجهة المنظمة"],
  ["supervisor", "الجهة المشرفة"],
  ["legalNote", "ملاحظة نظامية"],
  ["website", "الموقع الإلكتروني"],
];

function renderEditor() {
  const a = state.analysis;
  if (!a) return;
  $("#editor").hidden = false;
  const au = a.auction;
  const dateBlock = (key, label) => {
    const d = au[key] || {};
    return `<div class="field"><span>${label}</span>
      <div class="row">
        <input data-date="${key}.dayName" placeholder="اليوم" value="${esc(d.dayName)}" style="flex:1" />
        <input data-date="${key}.date" placeholder="3 يناير" value="${esc(d.date)}" style="flex:1" />
      </div>
      <div class="row">
        <input data-date="${key}.year" placeholder="السنة" value="${esc(d.year)}" style="flex:1" />
        <input data-date="${key}.time" placeholder="الساعة 10:00 صباحًا" value="${esc(d.time)}" style="flex:2" />
      </div></div>`;
  };
  $("#auction-form").innerHTML =
    AUCTION_FIELDS.map(([k, l]) => `<label class="field"><span>${l}</span><input data-auction="${k}" value="${esc(au[k])}" /></label>`).join("") +
    `<label class="field"><span>الاستخدام (افصل بفاصلة)</span><input data-list="usage" value="${esc(au.usage.join("، "))}" /></label>
     <label class="field"><span>أرقام التواصل (افصل بفاصلة)</span><input data-list="phones" dir="ltr" value="${esc(au.phones.join(", "))}" /></label>
     ${dateBlock("startDate", "بداية المزاد")}
     ${dateBlock("endDate", "نهاية المزاد")}
     <label class="field"><span>الأطوال (سطر لكل ضلع: الجهة | الطول)</span><textarea data-lines="dimensions" rows="4">${esc(
       au.dimensions.map((d) => `${d.side} | ${d.length}`).join("\n"),
     )}</textarea></label>
     <label class="field"><span>الشوارع (الاسم | العرض)</span><textarea data-lines="streets" rows="4">${esc(
       au.streets.map((s) => `${s.name} | ${s.width ?? ""}`).join("\n"),
     )}</textarea></label>
     <label class="field wide"><span>المعالم المحيطة (الاسم | النوع: ${LANDMARK_KINDS.join("/")} | سطر صغير اختياري)</span><textarea data-lines="landmarks" rows="5">${esc(
       au.landmarks.map((l) => [l.name, l.kind, l.note ?? ""].join(" | ")).join("\n"),
     )}</textarea></label>`;

  renderScenes();
  renderGallery();

  const s = state.settings;
  $("#voice-provider").value = s.voiceProvider;
  $("#voice-edge").innerHTML = config.edgeVoices.map((v) => `<option value="${v.id}">${esc(v.label)}</option>`).join("");
  if (s.voiceProvider === "edge") $("#voice-edge").value = s.voice;
  $("#voice-11").value = s.voiceProvider === "elevenlabs" ? s.voice : config.elevenVoice || "";
  $("#rate").value = parseInt(s.rate, 10) || 0;
  $("#rate-val").textContent = s.rate;
  $("#captions").checked = s.showCaptions;
  $("#music-name").textContent = s.music ? "✓ تم رفع موسيقى" : "";
  $("#remove-music").hidden = !s.music;
  $("#c-primary").value = a.theme.primary;
  $("#c-accent").value = a.theme.accent;
  toggleVoiceFields();
  dirty = false;
}

function renderScenes() {
  const a = state.analysis;
  const byId = Object.fromEntries(state.images.map((i) => [i.id, i]));
  $("#scenes").innerHTML = a.scenes
    .map((s, i) => {
      const img = s.imageId && byId[s.imageId];
      return `<div class="scene" data-i="${i}">
        <div class="scene-thumb" data-pick="${i}" style="${img ? `background-image:url('${fileUrl(img)}')` : ""}">${img ? "" : "اختر صورة"}</div>
        <div>
          <div class="scene-top">
            <span class="scene-num">${i + 1}</span>
            <select data-f="type">${Object.entries(SCENE_TYPES)
              .map(([k, l]) => `<option value="${k}" ${k === s.type ? "selected" : ""}>${l}</option>`)
              .join("")}</select>
            <span class="spacer"></span>
            <button class="btn link" data-move="-1" title="لأعلى">▲</button>
            <button class="btn link" data-move="1" title="لأسفل">▼</button>
            <button class="btn link danger" data-del title="حذف">✕</button>
          </div>
          <label class="field"><span>نص التعليق الصوتي</span><textarea class="narr" data-f="narration" rows="2">${esc(s.narration)}</textarea></label>
          <div class="scene-fields">
            <label class="field"><span>سطر صغير أعلى</span><input data-f="kicker" value="${esc(s.kicker)}" /></label>
            <label class="field"><span>العنوان</span><input data-f="headline" value="${esc(s.headline)}" /></label>
            <label class="field"><span>رقم كبير</span><input data-f="bigNumber" dir="ltr" value="${esc(s.bigNumber)}" /></label>
            <label class="field"><span>سطر تحت الرقم</span><input data-f="unit" value="${esc(s.unit)}" /></label>
            <label class="field" style="grid-column: span 2"><span>شارات (افصل بفاصلة)</span><input data-f="chips" value="${esc(s.chips.join("، "))}" /></label>
          </div>
        </div>
      </div>`;
    })
    .join("");
  const words = a.scenes.reduce((n, s) => n + s.narration.trim().split(/\s+/).filter(Boolean).length, 0);
  $("#dur-estimate").textContent = `${a.scenes.length} مشاهد · المدة التقريبية ${Math.round(words / 2.4 + a.scenes.length * 1.2)} ثانية`;
}

function renderGallery() {
  const used = new Set(state.analysis?.scenes.map((s) => s.imageId));
  const roles = Object.fromEntries((state.analysis?.images || []).map((r) => [r.id, r]));
  const label = { crop: "صورة", photo: "صورة أصلية", page: "صفحة", upload: "مرفوعة" };
  $("#gallery").innerHTML = state.images
    .map(
      (img) => `<div class="gimg ${state.logos.includes(img.id) ? "logo" : ""} ${used.has(img.id) ? "sel" : ""}" title="${esc(roles[img.id]?.description || "")}">
        <img src="${fileUrl(img)}" loading="lazy" />
        <button class="star" data-logo="${img.id}" title="استخدام كشعار">★</button>
        <div class="cap"><span>${label[img.source] || ""} ${img.page ? "· ص" + img.page : ""}</span><span>${esc(roles[img.id]?.role || "")}</span></div>
      </div>`,
    )
    .join("");
}

function readEditor() {
  const a = state.analysis;
  const au = a.auction;
  const nn = (v) => (v.trim() === "" ? null : v.trim());
  for (const el of $$("[data-auction]")) {
    const k = el.dataset.auction;
    au[k] = k === "auctionName" ? el.value.trim() : nn(el.value);
  }
  for (const el of $$("[data-list]")) au[el.dataset.list] = el.value.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean);
  for (const key of ["startDate", "endDate"]) {
    const d = {};
    for (const f of ["dayName", "date", "year", "time"]) d[f] = nn($(`[data-date="${key}.${f}"]`).value);
    au[key] = Object.values(d).some(Boolean) ? d : null;
  }
  const lines = (name) => $(`[data-lines=${name}]`).value.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0]);
  au.dimensions = lines("dimensions").map(([side, length]) => ({ side, length: length || "" }));
  au.streets = lines("streets").map(([name, width]) => ({ name, width: width || null }));
  au.landmarks = lines("landmarks").map(([name, kind, note]) => ({
    name,
    kind: LANDMARK_KINDS.includes(kind) ? kind : "other",
    note: note || null,
  }));
  for (const el of $$(".scene")) {
    const s = a.scenes[+el.dataset.i];
    for (const f of $$("[data-f]", el)) {
      const k = f.dataset.f;
      if (k === "chips") s.chips = f.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
      else if (k === "type" || k === "narration") s[k] = f.value;
      else s[k] = nn(f.value);
    }
  }
  a.theme = { primary: $("#c-primary").value, accent: $("#c-accent").value };
  const provider = $("#voice-provider").value;
  return {
    analysis: a,
    logos: state.logos,
    settings: {
      voiceProvider: provider,
      voice: provider === "elevenlabs" ? $("#voice-11").value.trim() : $("#voice-edge").value,
      rate: `${+$("#rate").value >= 0 ? "+" : ""}${$("#rate").value}%`,
      showCaptions: $("#captions").checked,
    },
  };
}

async function save() {
  const body = readEditor();
  await api(`/api/projects/${state.id}`, jsonOpts("PUT", body));
  Object.assign(state.settings, body.settings);
  dirty = false;
}

function toggleVoiceFields() {
  const v = $("#voice-provider").value;
  $("#voice-edge-wrap").hidden = v !== "edge";
  $("#voice-11-wrap").hidden = v !== "elevenlabs";
}

function bindProjectActions() {
  app.addEventListener("input", (e) => {
    if (e.target.closest("#editor")) dirty = true;
    if (e.target.id === "rate") $("#rate-val").textContent = `${+e.target.value >= 0 ? "+" : ""}${e.target.value}%`;
  });
  app.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.id === "voice-provider") toggleVoiceFields();
    if (t.dataset.upload) {
      const f = t.files[0];
      if (!f) return;
      const fd = new FormData();
      try {
        if (t.dataset.upload === "music") {
          await withUploadedFile(fd, "music", f);
          await api(`/api/projects/${state.id}/music`, { method: "POST", body: fd });
          state.settings.music = "music";
          $("#music-name").textContent = "✓ " + f.name;
          $("#remove-music").hidden = false;
        } else {
          readEditor();
          await withUploadedFile(fd, "image", f);
          fd.append("asLogo", t.dataset.upload === "logo" ? "1" : "0");
          await save();
          await api(`/api/projects/${state.id}/images`, { method: "POST", body: fd });
          const p = await api(`/api/projects/${state.id}`);
          state.images = p.images;
          state.logos = p.logos;
          renderGallery();
        }
      } catch (err) {
        alert(err.message);
      }
      t.value = "";
    }
  });
  app.addEventListener("click", async (e) => {
    const t = e.target.closest("button, [data-pick], [data-logo]");
    if (!t) return;
    const a = state?.analysis;
    if (t.dataset.pick !== undefined) return openPicker(+t.dataset.pick);
    if (t.dataset.logo) {
      const id = t.dataset.logo;
      state.logos = state.logos.includes(id) ? state.logos.filter((x) => x !== id) : [...state.logos, id].slice(-3);
      dirty = true;
      return renderGallery();
    }
    if (t.dataset.move) {
      readEditor();
      const i = +t.closest(".scene").dataset.i, j = i + +t.dataset.move;
      if (j < 0 || j >= a.scenes.length) return;
      [a.scenes[i], a.scenes[j]] = [a.scenes[j], a.scenes[i]];
      dirty = true;
      return renderScenes();
    }
    if (t.dataset.del !== undefined) {
      readEditor();
      a.scenes.splice(+t.closest(".scene").dataset.i, 1);
      dirty = true;
      return renderScenes();
    }
    const act = t.dataset.act;
    try {
      if (act === "add-scene") {
        readEditor();
        a.scenes.push({ type: "image", narration: "", kicker: null, headline: null, bigNumber: null, unit: null, chips: [], imageId: null });
        dirty = true;
        renderScenes();
      } else if (act === "save") {
        await save();
        t.textContent = "✓ تم الحفظ";
        setTimeout(() => (t.textContent = "حفظ التعديلات"), 1500);
      } else if (act === "render") {
        await save();
        await api(`/api/projects/${state.id}/render`, { method: "POST" });
        refresh(state.id);
      } else if (act === "reanalyze") {
        if (!confirm("سيتم استبدال السيناريو الحالي بتحليل جديد. متابعة؟")) return;
        await api(`/api/projects/${state.id}/analyze`, jsonOpts("POST", {}));
        dirty = false;
        refresh(state.id, true);
      } else if (act === "retry") {
        await api(`/api/projects/${state.id}/analyze`, jsonOpts("POST", {}));
        refresh(state.id, true);
      } else if (act === "sample") {
        await api(`/api/projects/${state.id}/analyze`, jsonOpts("POST", { mode: "sample" }));
        refresh(state.id, true);
      } else if (act === "remove-music") {
        state.settings.music = null;
        await api(`/api/projects/${state.id}`, jsonOpts("PUT", { settings: { music: null } }));
        $("#music-name").textContent = "";
        $("#remove-music").hidden = true;
      }
    } catch (err) {
      alert(err.message);
    }
  });
}

function openPicker(sceneIndex) {
  readEditor();
  const dlg = $("#picker");
  const current = state.analysis.scenes[sceneIndex].imageId;
  $("#picker-grid").innerHTML =
    `<div class="gimg ${current ? "" : "sel"}" data-choose=""><div style="height:110px;display:grid;place-items:center" class="muted">بدون صورة</div><div class="cap">خلفية لونية</div></div>` +
    state.images
      .map(
        (img) => `<div class="gimg ${img.id === current ? "sel" : ""}" data-choose="${img.id}"><img src="${fileUrl(img)}" loading="lazy" /><div class="cap"><span>${img.id}</span><span>${img.width}×${img.height}</span></div></div>`,
      )
      .join("");
  dlg.onclick = (e) => {
    const c = e.target.closest("[data-choose]");
    if (c) {
      state.analysis.scenes[sceneIndex].imageId = c.dataset.choose || null;
      dirty = true;
      renderScenes();
      renderGallery();
      dlg.close();
    }
    if (e.target.closest("[data-close]") || e.target === dlg) dlg.close();
  };
  dlg.showModal();
}

/* ------------------------------ boot ------------------------------ */

config = await api("/api/config").catch(() => config);
$("#logout").hidden = !config.auth;
route();
