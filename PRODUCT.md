# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Personas que estudian la edición de un video y preparan referencias para crear contenido o dar contexto a un agente. La prioridad es pegar un enlace, entender las técnicas y copiar un prompt para replicar la edición.

## Product Purpose

Pasar de un video a una referencia verificable. El usuario puede revisar un corte, escuchar una frase y exportar solo el intervalo que le interesa.

## Operating Context

El estudio se usa en computadora y navegador móvil. La edición pública procesa el video en la pestaña. El análisis opcional con IA usa seis fotogramas y datos de edición, con un extracto de voz solo si se autoriza. La edición local usa el servidor Python en la computadora del usuario.

## Capabilities and Constraints

La web admite archivos hasta 64 MB y 90 segundos y enlaces HTTPS directos con CORS. Whisper Base se descarga a pedido. La edición local admite además páginas sociales y hasta 200 MB y cinco minutos. Ambas exportan texto, fotogramas y JSON. Los efectos son estimaciones.

## Brand Commitments

ClipKit. Español con voseo. El ejemplo solar atribuido a NASA Goddard / SDO está en src/clipkit_video/web/sample.mp4.
