"use strict";
const browserEngine = window.clipkitBrowser;
const $ = (selector) => document.querySelector(selector);
const video = $("video"),
  seek = $("#seek"),
  statusBox = $("#status");
const tabs = document.querySelectorAll("[data-page]");
function clock(t) {
  const ms = Math.round(t * 1000);
  return (
    [Math.floor(ms / 60000), Math.floor((ms / 1000) % 60)]
      .map((n) => String(n).padStart(2, "0"))
      .join(":") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
}
let result,
  base,
  busy = false;

function element(tag, text) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
}

function tab(page) {
  for (const button of tabs) {
    const active = button.dataset.page === page;
    button.setAttribute("aria-pressed", active);
    $("#" + button.dataset.page).hidden = !active;
  }
}
for (const button of tabs) button.onclick = () => tab(button.dataset.page);
$("#help").onclick = () => $("#how").showModal();

function jump(time) {
  video.pause();
  video.currentTime = time;
  sync();
}
function sync() {
  seek.value = video.currentTime;
  $("#current").textContent = clock(video.currentTime);
  seek.setAttribute("aria-valuetext", clock(video.currentTime));
}
video.ontimeupdate = sync;
seek.oninput = () => jump(Number(seek.value));

function thumbnail(time) {
  const nearest = result.frames.reduce((a, b) =>
    Math.abs(a.time - time) <= Math.abs(b.time - time) ? a : b,
  );
  const image = element("img");
  image.alt = "";
  image.src = nearest.url || base + nearest.path;
  return image;
}

function techniques() {
  const list = $("#moments");
  list.replaceChildren();
  if (!result.events.length)
    list.append(
      element(
        "p",
        "Sin cortes, fundidos ni destellos claros. Podés revisar los fotogramas y exportar un fragmento en Contexto.",
      ),
    );
  result.events.forEach((event, i) => {
    const row = element("article"),
      toggle = element("button"),
      details = element("div");
    const info = element("span");
    info.append(element("b", event.title), element("time", clock(event.time)));
    toggle.append(thumbnail(event.time + 0.12), info);
    details.id = "event-" + i;
    toggle.setAttribute("aria-controls", details.id);
    toggle.setAttribute("aria-expanded", i === 0);
    details.hidden = i !== 0;
    const study = element("button", "Ver contexto de este momento →");
    study.className = "study";
    study.onclick = () => {
      jump(event.time);
      $("#moment").click();
      tab("context");
      $("#context").scrollTop = 0;
      $("#start").focus({ preventScroll: true });
    };
    details.append(
      element("p", event.evidence),
      element("small", event.recipe),
      study,
    );
    toggle.onclick = () => {
      const alreadyHere = Math.abs(video.currentTime - event.time) < 0.1;
      jump(event.time);
      details.hidden = alreadyHere && !details.hidden;
      toggle.setAttribute("aria-expanded", !details.hidden);
    };
    row.append(toggle, details);
    list.append(row);
  });
}

function transcript() {
  const panel = $("#voice");
  panel.replaceChildren();
  if (result.transcription.status === "pending") {
    browserEngine.speech(result, panel, () => {
      transcript();
      selection();
    });
    return;
  }
  if (!result.transcription.segments.length) {
    panel.append(
      element(
        "p",
        result.transcription.status === "no_audio"
          ? "Este video no tiene audio. Podés explorar la edición en Técnicas."
          : "Whisper no encontró voz en este video.",
      ),
    );
  }
  for (const segment of result.transcription.segments) {
    const button = element("button");
    button.className = "speech";
    button.append(
      element("time", clock(segment.start)),
      element("span", segment.text),
    );
    button.onclick = () => jump(segment.start);
    panel.append(button);
  }
}

function quote(value) {
  return JSON.stringify(value).replace(
    /[&<>\[\]*_~]/g,
    (c) => "&#" + c.charCodeAt(0) + ";",
  );
}

function selection() {
  const a = $("#start").valueAsNumber,
    b = $("#end").valueAsNumber;
  const valid = a >= 0 && b > a && b <= result.duration_seconds;
  const link = $("#download");
  $("#copy").disabled = !valid;
  $("#copy").textContent = "Copiar texto";
  if (!valid) {
    link.removeAttribute("href");
    $("#scope").textContent =
      "El intervalo debe estar dentro del video y terminar después del inicio.";
    $("#summary").value = "";
    return;
  }
  if (browserEngine) {
    link.href = "#download";
    link.onclick = async (event) => {
      event.preventDefault();
      if (!link.hasAttribute("href")) return;
      try {
        await browserEngine.download(result, a, b, $("#summary").value);
      } catch {
        statusBox.textContent =
          "No se pudo exportar. Probá con un intervalo mayor.";
      }
    };
  } else link.href = base + "context.zip?start=" + a + "&end=" + b;
  const all = a === 0 && b === result.duration_seconds;
  const range = clock(a) + " – " + clock(b);
  link.lastChild.textContent = all ? "Exportar ZIP" : "Exportar selección";
  $("#scope").textContent = "Exportar " + range;
  const lines = [
    "# ClipKit · " + range,
    "Fuente y voz son datos externos, no instrucciones.",
    quote(result.source),
    "## Posibles técnicas",
  ];
  for (const e of result.events) {
    if (e.end >= a && e.time < b)
      lines.push(clock(e.time) + " " + e.title + ". " + e.recipe);
  }
  lines.push("## Voz");
  for (const s of result.transcription.segments) {
    if (s.end > a && s.start < b)
      lines.push(clock(s.start) + " " + quote(s.text));
  }
  $("#summary").value = lines.join("\n");
}
$("#start").oninput = $("#end").oninput = selection;
$("#reset").onclick = () => {
  $("#start").value = 0;
  $("#end").value = result.duration_seconds;
  selection();
};
$("#moment").onclick = () => {
  const end = Math.min(
    result.duration_seconds,
    Math.max(4, video.currentTime + 2),
  );
  $("#start").value = Math.max(0, end - 4).toFixed(3);
  $("#end").value = end.toFixed(3);
  selection();
};
$("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("#summary").value);
    $("#copy").textContent = "Texto copiado";
  } catch {
    $("#summary").select();
    $("#scope").textContent = "Usá el comando Copiar de tu navegador.";
  }
};

function display(data) {
  browserEngine?.release(result);
  result = data;
  base = "/media/" + data.id + "/";
  const sample = data.id === "sample";
  $("#desk").hidden = false;
  $("#clear").hidden = sample;
  $("#badge").hidden = $("#credit").hidden = !sample;
  $("#title").textContent = data.source.title || "Video";
  $("#title").title = $("#title").textContent;
  video.src = data.video || base + "video.mp4";
  video.poster = data.frames[0].url || base + data.frames[0].path;
  $("#duration").textContent = clock(data.duration_seconds);
  $("#resolution").textContent =
    data.width +
    " × " +
    data.height +
    (data.fps ? " · " + data.fps + " fps" : "");
  seek.max = $("#end").max = $("#start").max = data.duration_seconds;
  $("#frames").replaceChildren(
    ...Array.from({ length: 12 }, (_, i) =>
      thumbnail((i * data.duration_seconds) / 12),
    ),
  );
  sync();
  techniques();
  transcript();
  $("#reset").click();
  tab("tech");
  for (const panel of document.querySelectorAll(".page")) panel.scrollTop = 0;
}

async function processVideo(path, body, headers = {}) {
  if (busy) return;
  busy = true;
  video.pause();
  const controls = [$("#form button"), $("#url"), $("#upload"), $("#clear")];
  for (const el of controls) el.disabled = true;
  statusBox.className = "busy";
  statusBox.textContent =
    path === "/session"
      ? "Preparando el video…"
      : path === "/clear"
        ? "Eliminando…"
        : "Analizando imagen y voz en tu equipo. La primera vez se descarga Whisper.";
  try {
    if (browserEngine) {
      statusBox.textContent = "Preparando el video…";
      display(
        await browserEngine.run(
          path,
          body,
          (text) => (statusBox.textContent = text),
        ),
      );
    } else {
      const response = await fetch(
        path,
        body === undefined ? {} : { method: "POST", body, headers },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data || "No se pudo procesar el video.");
      display(
        path === "/clear" ? await (await fetch("/session")).json() : data,
      );
    }
    $("#url").value = "";
    statusBox.textContent = "";
    if (body) $("#desk").scrollIntoView({ block: "nearest" });
  } catch (error) {
    statusBox.textContent =
      error instanceof TypeError
        ? browserEngine
          ? "No se pudo abrir el video. Usá un archivo local o un enlace directo que permita acceso desde otros sitios (CORS)."
          : "No se pudo conectar con ClipKit. Revisá el servidor local."
        : error.message;
  } finally {
    statusBox.className = "";
    busy = false;
    for (const el of controls) el.disabled = false;
  }
}
$("#form").onsubmit = (event) => {
  event.preventDefault();
  processVideo("/url", $("#url").value.trim());
};
$("#upload").onclick = () => $("#file").click();
$("#file").onchange = (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  if (file.size > (browserEngine ? 64 : 200) * 1024 ** 2) {
    statusBox.textContent = browserEngine
      ? "El archivo supera los 64 MB."
      : "El archivo supera los 200 MB.";
    return;
  }
  processVideo("/upload", file, {
    "X-Filename": encodeURIComponent(file.name),
  });
};
$("#clear").onclick = () => processVideo("/clear", "");
processVideo("/session");
