# Third-party parts

| Part | Used for | Licence |
|---|---|---|
| [Capacitor](https://github.com/ionic-team/capacitor) | Android shell | MIT |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.12.40 | runs the built-in voice | Apache-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) (inside sherpa-onnx) | runs the built-in voice | MIT |
| [espeak-ng](https://github.com/espeak-ng/espeak-ng) (inside sherpa-onnx, plus its Urdu data) | Urdu pronunciation | **GPL-3.0-or-later** ([text](app/licences/GPL-3.0.txt)) |
| Piper voice `ur_PK-fasih-medium` ([card](app/tools/VOICE_MODEL_CARD.md)) | built-in voice and the recorded sentences in `app/www/audio` | MIT |
| [Gulzar](https://github.com/simoncozens/Gulzar) | Urdu letters | [SIL OFL 1.1](app/www/fonts/Gulzar-OFL.txt) |
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) | English letters | [SIL OFL 1.1](app/www/fonts/PlusJakartaSans-OFL.txt) |
| [liblouis](https://github.com/liblouis/liblouis) `ur-pk-g2` table | checked against for a few Grade 2 signs; not included | LGPL-2.1-or-later |

**What the GPL part means.** The APK contains espeak-ng, so the APK as a whole must be shared under the GPL's terms: free to pass on, with its source code available. This public repository provides that source. To publish a closed version, remove the built-in voice (`app/tools/get_voice.sh`, `BuiltinVoice.java`) and rely on the phone's own Urdu voice.
