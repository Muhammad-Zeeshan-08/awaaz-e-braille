"""Records every fixed Urdu sentence of the app into www/audio/ as small MP3s.

Needs: pip install "sherpa-onnx==1.12.40" numpy, ffmpeg, node, and the voice
vits-piper-ur_PK-fasih-medium (see tools/get_voice.sh).
Usage: python tools/make_audio.py VOICE_DIR
A clip recorded by a person can replace any file: keep its name (see index.json).
"""
import hashlib
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import sherpa_onnx as so

APP = Path(__file__).resolve().parents[1]
OUT = APP / "www" / "audio"
voice = Path(sys.argv[1])
phrases = json.loads(subprocess.check_output(["node", str(APP / "tools" / "list_phrases.mjs")]))   # [text, spelling to speak]
tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(vits=so.OfflineTtsVitsModelConfig(
    model=str(next(voice.glob("*.onnx"))), tokens=str(voice / "tokens.txt"), data_dir=str(voice / "espeak-ng-data"),
    noise_scale=0.4, noise_scale_w=0.5), num_threads=4)))
OUT.mkdir(parents=True, exist_ok=True)
index = {}


def spoken(text):
    return text if text[-1] in "۔؟!:" else text + "۔"   # a full stop gives a natural ending


def encode(job):
    path, pcm, rate = job
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "-",
                    "-af", "treble=g=4:f=3000,alimiter=limit=0.89:level=0",   # clearer consonants on small phone speakers
                    "-ac", "1", "-b:a", "48k", str(path)], input=pcm, check=True)


jobs = []
for text, spelling in phrases:
    name = hashlib.sha1((spelling + "|2").encode()).hexdigest()[:10] + ".mp3"
    index[text] = name
    if (OUT / name).exists():
        continue
    a = tts.generate(spoken(spelling), speed=0.92)
    x = np.array(a.samples, np.float32)
    loud = np.nonzero(np.abs(x) > 0.004)[0]
    x = x[max(0, loud[0] - 1100): loud[-1] + 3300]
    x = np.concatenate([np.zeros(1300, np.float32), x * 0.89 / np.abs(x).max(), np.zeros(1100, np.float32)])
    jobs.append((OUT / name, (x * 32767).astype("<i2").tobytes(), a.sample_rate))
with ThreadPoolExecutor(4) as pool:
    list(pool.map(encode, jobs))
for old in OUT.glob("*.mp3"):
    if old.name not in index.values():
        old.unlink()
(OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=0), encoding="utf-8")
print(len(index), "clips,", sum(f.stat().st_size for f in OUT.glob("*.mp3")) // 1024, "KB")
