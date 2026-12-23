"""
Modular Urdu Text-to-Speech Engine with Graceful Offline Fallback.

Speed notes:
- gTTS splits long text into ~100-character chunks and normally fetches them
  one after another. A full Braille page produces many chunks, so we fetch
  them in parallel and join the MP3 bytes in order (MP3 frames concatenate
  cleanly, which is exactly what gTTS itself does when writing to a file).
- Results are cached in memory by text, so replaying or re-scanning the same
  page costs nothing.
- Audio is produced in memory; temp files are only used where an API needs one.
"""

import io
import os
import tempfile
import logging
import threading
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from typing import Tuple, Optional

from gtts import gTTS

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("UrduTTS")

AudioResult = Tuple[Optional[bytes], str, str]  # (audio_bytes, mime_type, status)


class UrduTTSEngine:
    def __init__(self, primary_lang: str = "ur", cache_size: int = 64, max_workers: int = 8):
        self.primary_lang = primary_lang
        self.cache_size = cache_size
        self.max_workers = max_workers
        self._cache: "OrderedDict[str, Tuple[bytes, str, str]]" = OrderedDict()
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ cache
    def _cache_get(self, key: str):
        with self._lock:
            hit = self._cache.get(key)
            if hit is not None:
                self._cache.move_to_end(key)
            return hit

    def _cache_put(self, key: str, value: Tuple[bytes, str, str]) -> None:
        if self.cache_size <= 0:
            return
        with self._lock:
            self._cache[key] = value
            self._cache.move_to_end(key)
            while len(self._cache) > self.cache_size:
                self._cache.popitem(last=False)

    # ---------------------------------------------------------------- engines
    def _gtts_chunk(self, chunk: str) -> bytes:
        buf = io.BytesIO()
        gTTS(text=chunk, lang=self.primary_lang, slow=False).write_to_fp(buf)
        return buf.getvalue()

    def _gtts_bytes(self, text: str) -> bytes:
        try:
            # gTTS's own tokenizer, so chunk boundaries match what it would
            # have sent sequentially.
            chunks = gTTS(text=text, lang=self.primary_lang)._tokenize(text)
        except Exception:
            chunks = [text]
        if len(chunks) <= 1:
            return self._gtts_chunk(text)
        workers = min(self.max_workers, len(chunks))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            parts = list(pool.map(self._gtts_chunk, chunks))
        return b"".join(parts)

    @staticmethod
    def _pyttsx3_bytes(text: str) -> bytes:
        import pyttsx3
        engine = pyttsx3.init()
        fd, path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            engine.save_to_file(text, path)
            engine.runAndWait()
            with open(path, "rb") as f:
                return f.read()
        finally:
            try:
                os.unlink(path)
            except OSError:
                pass

    # ------------------------------------------------------------- public API
    def synthesize(self, text: str) -> AudioResult:
        """Returns (audio_bytes, mime_type, status). audio_bytes is None on failure."""
        if not text or not text.strip():
            return None, "", "Error: Empty text provided for audio generation."

        key = text.strip()
        cached = self._cache_get(key)
        if cached is not None:
            audio, mime, status = cached
            return audio, mime, f"{status} [cached]"

        # Attempt 1: Online High-Quality gTTS Engine
        try:
            audio = self._gtts_bytes(key)
            result = (audio, "audio/mpeg", "Success (gTTS Engine)")
            self._cache_put(key, result)
            return result
        except Exception as e:
            logger.warning(f"gTTS online generation failed ({e}). Attempting offline pyttsx3 fallback.")

        # Attempt 2: Offline PyTTSx3 Fallback Engine (not cached, so we retry
        # the better online voice next time the network is back).
        try:
            audio = self._pyttsx3_bytes(key)
            return audio, "audio/wav", "Success (Offline Fallback Engine)"
        except Exception as fallback_err:
            logger.error(f"TTS Offline Fallback Engine failed: {fallback_err}")
            return None, "", f"TTS Generation Error: {fallback_err}"

    def generate_audio(self, text: str) -> Tuple[Optional[str], str]:
        """
        Backwards-compatible API: converts Urdu text into an audio file path.
        Returns tuple: (audio_file_path, engine_used_status_message).
        """
        audio, mime, status = self.synthesize(text)
        if audio is None:
            return None, status
        suffix = ".wav" if mime == "audio/wav" else ".mp3"
        fd, path = tempfile.mkstemp(suffix=suffix)
        with os.fdopen(fd, "wb") as f:
            f.write(audio)
        return path, status
