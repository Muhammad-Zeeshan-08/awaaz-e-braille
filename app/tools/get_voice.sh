#!/usr/bin/env bash
# Downloads the offline Urdu voice and its engine into the Android project.
# (Too large for git.) Voice: piper ur_PK "fasih", MIT. Engine: sherpa-onnx, Apache-2.0,
# which contains espeak-ng (GPL-3.0); see THIRD_PARTY.md.
set -euo pipefail
cd "$(dirname "$0")/../android"
V=1.12.40
BASE=https://github.com/k2-fsa/sherpa-onnx/releases/download
mkdir -p app/libs app/src/main/assets/voice
[ -f app/libs/sherpa-onnx.aar ] || curl -fL --retry 4 "$BASE/v$V/sherpa-onnx-$V.aar" -o app/libs/sherpa-onnx.aar
if [ ! -f app/src/main/assets/voice/model.onnx ]; then
  T=$(mktemp -d)
  curl -fL --retry 4 "$BASE/tts-models/vits-piper-ur_PK-fasih-medium-int8.tar.bz2" | tar xj -C "$T"
  D="$T/vits-piper-ur_PK-fasih-medium-int8"
  cp "$D/ur_PK-fasih-medium.onnx" app/src/main/assets/voice/model.onnx
  cp "$D/tokens.txt" app/src/main/assets/voice/
  # Only Urdu (and the English fallback espeak loads) of the 100+ languages.
  E=app/src/main/assets/voice/espeak-ng-data
  mkdir -p "$E/lang/inc" "$E/lang/gmw"
  cp "$D"/espeak-ng-data/{phondata,phondata-manifest,phonindex,phontab,intonations,ur_dict,en_dict} "$E/"
  cp "$D/espeak-ng-data/lang/inc/ur" "$E/lang/inc/"
  cp "$D/espeak-ng-data/lang/gmw/en" "$E/lang/gmw/"
  rm -rf "$T"
fi
ls -la app/libs app/src/main/assets/voice
