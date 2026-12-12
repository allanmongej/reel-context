# Third-party software

The MIT license in this repository covers the original ClipKit source code and
documentation. Dependencies and model weights retain their own licenses.
Dependencies are installed separately with pip; their code, binaries and model
weights are not included in this repository.

| Component | Direct dependency version | Upstream license |
| --- | --- | --- |
| [NumPy](https://numpy.org/) | >=1.26 | [BSD-3-Clause](https://github.com/numpy/numpy/blob/main/LICENSE.txt) |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | 2026.8.19 | [Unlicense](https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE) for the Python source/package used here. Other upstream release artifacts may include third-party components under additional licenses. |
| [OpenAI Whisper](https://github.com/openai/whisper) | 20250625 | [MIT](https://github.com/openai/whisper/blob/main/LICENSE). Whisper code and released model weights are covered by upstream's license. |
| [imageio-ffmpeg](https://github.com/imageio/imageio-ffmpeg) | 0.6.0 | [BSD-2-Clause](https://github.com/imageio/imageio-ffmpeg/blob/main/LICENSE) for the Python wrapper. |

FFmpeg is executed as a separate process. The binary supplied by the installed
imageio-ffmpeg wheel on the tested macOS arm64 system reports GPL version 2 or later.
Other builds may have different LGPL/GPL terms depending on their configuration;
see [FFmpeg's license information](https://ffmpeg.org/legal.html). The wrapper's
BSD license does not replace the binary's license. This repository does not
redistribute an FFmpeg binary or a prebuilt application containing dependencies.

Transitive dependencies keep their upstream licenses as well. A future release
that bundles dependencies or binaries must include their applicable notices and
meet their distribution requirements. Downloaded videos and their transcripts
are not relicensed by this project's MIT license.

## Studio example

`src/clipkit_video/web/sample.mp4` is a silent, cropped, scaled and re-edited
excerpt from [NASA’s SDO Captures a February Solar Flare Triple Play](https://svs.gsfc.nasa.gov/14536/).
Credit NASA’s Goddard Space Flight Center / SDO. The example excludes the original
music and closing logo. The preview strip in `web/preview.jpg` combines four
scaled stills from that montage. The project is independent of NASA.

## Typography

Manrope Latin variable (Fontsource 5.3.2) is distributed under the SIL Open
Font License 1.1. See [OFL.txt](src/clipkit_video/web/OFL.txt) for the full notice.

## Browser build

The static site ships bundled [Mediabunny](https://github.com/Vanilagy/mediabunny/tree/v1.66.7)
(MPL-2.0, unmodified upstream source at that link), [fflate](https://github.com/101arrowz/fflate)
(MIT), [Transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0)
and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). See
`hosted/package-lock.json` for versions and `/licenses.txt` in the static build for notices.
[Whisper Base ONNX weights](https://huggingface.co/Xenova/whisper-base) are fetched
on demand by the browser and are not distributed in the repository or site build.
