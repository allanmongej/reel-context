---
name: ClipKit
description: Estudio para analizar un video y copiar un prompt con el ritmo de su edición.
colors:
  ink: "#211f34"
  muted: "#615f74"
  paper: "#f7f7fb"
  line: "#deddea"
  white: "#ffffff"
  violet: "#593edd"
  violet-ink: "#4a32bb"
  wash: "#eeebff"
  mark: "#c0afff"
  mint: "#85ddc5"
  apricot: "#ffc786"
  rose: "#ffa2bf"
typography:
  display:
    fontFamily: "Manrope, sans-serif"
    fontSize: "clamp(2.25rem, 4.5vw, 3.45rem)"
    fontWeight: 800
    lineHeight: 1.17
    letterSpacing: "-0.04em"
  title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: 1.17
    letterSpacing: "-0.035em"
  body:
    fontFamily: "Manrope, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.55
  label:
    fontFamily: "Manrope, sans-serif"
    fontSize: "0.92rem"
    fontWeight: 750
    lineHeight: 1.55
rounded:
  time: "4px"
  frame: "6px"
  field: "8px"
  button: "10px"
  panel: "14px"
  form: "16px"
spacing:
  icon: "8px"
  group: "14px"
  inset: "18px"
  columns: "26px"
components:
  link-form:
    backgroundColor: "{colors.white}"
    textColor: "{colors.muted}"
    rounded: "{rounded.form}"
    padding: "9px 9px 9px 24px"
  button-primary:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.white}"
    rounded: "{rounded.button}"
    typography: "{typography.label}"
    padding: "0 18px"
  button-secondary:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.violet-ink}"
    rounded: "{rounded.button}"
    typography: "{typography.label}"
    padding: "0 16px"
  button-clear:
    backgroundColor: "{colors.white}"
    textColor: "{colors.muted}"
    rounded: "{rounded.button}"
    padding: "0 12px"
  button-study:
    textColor: "{colors.violet-ink}"
    typography: "{typography.label}"
  tab-selected:
    textColor: "{colors.violet-ink}"
    backgroundColor: "{colors.wash}"
    rounded: "{rounded.button}"
    padding: "0 8px"
  event-time:
    textColor: "{colors.ink}"
    backgroundColor: "{colors.mark}"
    rounded: "{rounded.time}"
    padding: "1px 6px"
  interval-field:
    rounded: "{rounded.field}"
    width: "100%"
    padding: "9px"
---

# Design System: ClipKit

## Overview

**Creative North Star: "Guion de rodaje"**

El enlace ocupa el centro de la página. La persona pega la dirección, lee qué admite su edición de ClipKit y elige Analizar. Cuatro fotogramas del ejemplo muestran cómo se lee una secuencia.

En el estudio, cada técnica tiene una hora y una imagen. Al abrirla, el reproductor salta a ese momento. El prompt usa tiempos relativos al inicio de la selección para recrear el ritmo con otras tomas.

**Key Characteristics**

- Papel claro y tinta oscura.
- Acciones principales en violeta.
- Fotogramas reales y tiempos alineados.

## Colors

### Primary

El violeta identifica Analizar y Copiar prompt. El violeta oscuro sobre lavanda clara distingue acciones secundarias, la pestaña seleccionada y el progreso.

### Secondary

**The Sequence Rule.** Repetí lavanda, menta, ámbar y rosa en orden de aparición. La marca en la tira y el tiempo de la técnica correspondiente comparten color.

### Neutral

El fondo de papel separa las superficies blancas. Usá tinta para títulos y datos, gris violáceo para ayuda y líneas finas para dividir filas.

## Typography

Manrope variable con respaldo sans-serif cubre toda la interfaz. Los encabezados combinan peso alto y espaciado estrecho. Las cifras tabulares mantienen estables el reloj y los campos de intervalo.

### Hierarchy

El título de entrada se ajusta al ancho disponible. En móvil usa `clamp(1.95rem, 8vw, 2.4rem)`. El nombre del video baja a 1.2rem. La introducción ocupa hasta 54ch y las etiquetas de acción pesan más que el texto de lectura.

## Layout

La cabecera y el estudio comparten ancho (90%, hasta 1280px). La entrada se centra en 760px como máximo. El reproductor ocupa 1.75fr y el panel de análisis 1fr con un mínimo de 360px. El panel se desplaza por dentro.

Hasta 960px, el estudio ocupa el 92% del ancho y el panel sigue al video en el flujo de la página. Hasta 630px, Analizar ocupa su propia fila, los límites quedan debajo de Elegir archivo y la tira conserva cuatro columnas.

## Elevation & Depth

El formulario combina dos sombras suaves (`0 6px 26px #30266510, 0 1px 5px #3026651c`). En WebKit, la sombra del cursor blanco (`0 1px 5px #0009`) permite seguirlo sobre imágenes claras. Al acortar el intervalo, un contorno lavanda de 3px delimita la selección y una sombra (`0 0 0 100vw #13102acc`) oscurece el resto de la tira. La ayuda oscurece el fondo con `#18132b88`.

## Shapes

Los radios crecen desde las marcas de tiempo hasta los paneles. El reproductor y el análisis comparten silueta. Las líneas de 1px separan las técnicas. Los iconos de trazo redondo acompañan las etiquetas.

## Components

- **Enlace.** El campo y Analizar comparten un contorno de foco de 3px, separado 3px. Al arrastrar un archivo sobre la zona aparece un borde discontinuo violeta.
- **Acciones.** Al pasar el puntero, el botón principal se oscurece, el secundario intensifica su fondo y Eliminar video cambia a rojo. Las acciones deshabilitadas quedan al 57% de opacidad.
- **Tira.** El ejemplo agrupa imágenes, tiempos, fuente y duración en un botón. Al entrar al estudio, la tira se revela de izquierda a derecha en 0.48s si se permite el movimiento.
- **Análisis.** Técnicas, Transcripción y Prompt indican la selección con `aria-pressed`. La primera técnica se abre al inicio. Cada fila reúne miniatura, nombre, tiempo y flecha de expansión. El detalle explica la señal y permite abrir el prompt de ese momento.
- **Intervalo.** Desde y Hasta actualizan el prompt y el ZIP. En Técnicas y Transcripción, Copiar prompt aparece en la barra de acciones. En Prompt se ubica debajo del texto. Un intervalo inválido muestra el motivo y deshabilita ambas salidas. Los errores de carga aparecen en una franja rosada con texto oscuro.

## Do's and Don'ts

### Do:

- **Do** — Mantené los controles táctiles de al menos 44px y el foco visible.
- **Do** — Conservá el crédito de la fuente junto al ejemplo.

### Don't:

- **Don't** — Evitá asignar significados fijos a los colores de la secuencia.
- **Don't** — Evitá presentar una técnica estimada como un hecho confirmado.
