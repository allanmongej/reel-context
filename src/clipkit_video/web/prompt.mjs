// Keep untrusted titles, URLs and speech out of instructions copied to another tool.
export function editingPrompt(video, start, end) {
  const seconds = (time) => Number(time.toFixed(3));
  const format =
    video.width +
    " × " +
    video.height +
    (video.fps ? " a " + video.fps + " fps" : "");
  const cues = [];
  for (const event of video.events) {
    if (event.time >= end || (event.end <= start && event.time < start))
      continue;
    const from = seconds(Math.max(0, event.time - start));
    const to = seconds(Math.min(end, event.end) - start);
    const timing = to > from ? from + "–" + to : from;
    cues.push(timing + " s · " + event.title + ". " + event.recipe);
  }
  return [
    "Creá un plan de edición para mi material de " +
      seconds(end - start) +
      " s en " +
      format +
      ". Si te falta el tema, preguntámelo primero.",
    cues.length
      ? "Recreá este ritmo con planos originales. Los tiempos son aproximados y parten de cero.\n" +
        cues.join("\n")
      : "Tramo sin efectos detectados. Proponé una toma continua que mantenga el ritmo con movimiento dentro del plano.",
    "Devolvé una lista de planos con inicio, duración, encuadre, acción y pasos de edición. Respetá la duración total y distinguí tus propuestas de los efectos detectados.",
  ].join("\n\n");
}
