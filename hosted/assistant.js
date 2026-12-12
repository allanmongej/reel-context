const endpoint = "https://clipkit-analysis.aged-river-406b.workers.dev";
const $ = (selector) => document.querySelector(selector);
function frameTimes(data) {
  const anchors = data.events
    .filter((e) => e.kind === "cut")
    .map((e) => e.time);
  // Give each shot a representative frame, then subdivide the longest shots.
  const edges = [0, ...anchors, data.duration_seconds];
  const times = [];
  if (anchors.length > 5)
    return Array.from(
      { length: 6 },
      (_, i) => (data.duration_seconds * (i + 0.5)) / 6,
    );
  for (let i = 1; i < edges.length; i++)
    times.push((edges[i - 1] + edges[i]) / 2);
  while (times.length < 6) {
    const points = [0, ...times, data.duration_seconds];
    let at = 1;
    for (let i = 2; i < points.length; i++)
      if (points[i] - points[i - 1] > points[at] - points[at - 1]) at = i;
    times.splice(at - 1, 0, (points[at - 1] + points[at]) / 2);
  }
  return times;
}
async function makeSheet(video, canvas) {
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#171620";
  ctx.fillRect(0, 0, 768, 432);
  const frames = frameTimes(video).map((t) =>
    video.frames.reduce((a, b) =>
      Math.abs(a.time - t) <= Math.abs(b.time - t) ? a : b,
    ),
  );
  for (const [i, frame] of frames.entries()) {
    const image = new Image();
    image.src = frame.url;
    await image.decode();
    const scale = Math.min(256 / image.width, 216 / image.height);
    const w = image.width * scale,
      h = image.height * scale;
    ctx.drawImage(
      image,
      (i % 3) * 256 + (256 - w) / 2,
      Math.floor(i / 3) * 216 + (216 - h) / 2,
      w,
      h,
    );
  }
  return frames.map((f) => Math.min(video.duration_seconds, f.time));
}
function requestBody(video, times, includeVoice) {
  let transcript = "";
  if (includeVoice) {
    for (const segment of video.transcription.segments) {
      const next = (transcript + " " + segment.text).trim();
      if (new TextEncoder().encode(next).length > 1500) break;
      transcript = next;
    }
  }
  return {
    image: $("#sheet").toDataURL("image/jpeg", 0.76),
    duration: video.duration_seconds,
    times,
    format:
      video.width === video.height
        ? "cuadrado"
        : video.width > video.height
          ? "horizontal"
          : "vertical",
    cuts: video.events.slice(0, 24).map((e) => [e.time, e.kind]),
    transcript,
  };
}
export function createAssistant() {
  const dialog = $("#reviewAI"),
    run = $("#runAI"),
    state = $("#aiState");
  let video,
    times,
    pending = false,
    done = false,
    remaining,
    reset = 0,
    blocked = false,
    renewal,
    version = 0;
  function showQuota(q) {
    if (!Number.isInteger(q.remaining) || !q.reset) return;
    remaining = q.remaining;
    reset = q.reset;
    clearTimeout(renewal);
    if (reset > Date.now())
      renewal = setTimeout(refresh, reset - Date.now() + 1000);
    const hour = new Date(reset).toLocaleTimeString("es", {
      hour: "2-digit",
      minute: "2-digit",
    });
    for (const el of document.querySelectorAll("[data-quota]")) {
      el.textContent = remaining
        ? "100 análisis con IA al día para la comunidad · " +
          (remaining === 1 ? "Queda 1" : "Quedan " + remaining)
        : "Se agotaron los 100 análisis con IA de hoy. Vuelven a las " +
          hour +
          ". El análisis básico sigue gratis.";
    }
    run.disabled = !remaining || blocked || pending || !times;
  }
  async function refresh() {
    const current = ++version;
    try {
      const response = await fetch(endpoint + "/quota", {
        credentials: "omit",
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) throw Error();
      const quota = await response.json();
      if (current !== version) return;
      if (quota.reset !== reset) blocked = false;
      showQuota(quota);
    } catch {
      if (current !== version) return;
      remaining = undefined;
      run.disabled = true;
      for (const el of document.querySelectorAll("[data-quota]"))
        el.textContent =
          "No se pudo consultar el cupo de IA. El análisis básico sigue disponible.";
    }
  }
  refresh();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !pending) refresh();
  });
  $("#openAI").onclick = async () => {
    dialog.showModal();
    if (done || pending) return;
    run.disabled = true;
    $("#aiVoice").hidden = !video.transcription.segments.length;
    times = null;
    state.textContent = "Preparando la vista previa…";
    const active = video;
    try {
      const sheet = await makeSheet(active, $("#sheet"));
      if (active !== video) return;
      times = sheet;
      await refresh();
      if (active !== video) return;
      state.textContent = blocked ? "Tu red ya usó sus 3 intentos de hoy." : "";
    } catch {
      state.textContent =
        "No se pudieron preparar los fotogramas. Volvé a abrir el análisis.";
    }
  };
  run.onclick = async () => {
    if (pending || done || !times || blocked || !remaining) return;
    const active = video;
    ++version;
    pending = run.disabled = true;
    state.textContent = "Analizando el estilo y preparando el prompt…";
    try {
      const response = await fetch(endpoint + "/analyze", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify(
          requestBody(active, times, $("#includeVoice").checked),
        ),
      });
      const data = await response.json();
      if (active !== video) return;
      showQuota(data);
      if (data.error === "network") {
        blocked = true;
        state.textContent =
          "Tu red ya usó sus 3 intentos de hoy. Podés seguir con el análisis básico.";
        return;
      }
      if (data.error === "full") {
        state.textContent = "";
        return;
      }
      if (!response.ok || !data.prompt || !data.analysis) throw Error();
      $("#aiAnalysis").textContent = data.analysis;
      $("#aiPrompt").textContent = data.prompt;
      $("#aiConsent").hidden = done = true;
      $("#aiResult").hidden = false;
      state.textContent = "";
      $("#openAI").textContent = "Ver análisis de IA";
      dialog.scrollTop = 0;
      $("#copyAI").focus({ preventScroll: true });
    } catch {
      if (active !== video) return;
      state.textContent =
        "La IA no pudo completar el análisis. Podés seguir usando el prompt básico.";
      await refresh();
    } finally {
      if (active === video) {
        pending = false;
        run.disabled = done || blocked || !remaining;
      }
    }
  };
  $("#copyAI").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("#aiPrompt").textContent);
      $("#copyAI").textContent = "Prompt copiado";
    } catch {
      window.getSelection().selectAllChildren($("#aiPrompt"));
      state.textContent = "Usá el comando Copiar de tu navegador.";
    }
  };
  return {
    setVideo(data) {
      video = data;
      times = null;
      done = pending = false;
      $("#aiResult").hidden = true;
      $("#aiConsent").hidden = false;
      $("#openAI").textContent = "Analizar con IA";
      $("#copyAI").textContent = "Copiar prompt de IA";
      $("#includeVoice").checked = false;
      $("#aiAnalysis").textContent =
        $("#aiPrompt").textContent =
        state.textContent =
          "";
      $("#sheet").getContext("2d").clearRect(0, 0, 768, 432);
      if (!data) refresh();
    },
  };
}
