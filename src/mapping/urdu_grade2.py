"""
Urdu Grade 2 (contracted) Braille decoding.

Data lives in data/grade2_contractions.json, transcribed from the Urdu Braille
chart in dataset/grade2/contraction_chart/. Rules applied to each word (a run
of cells between spaces):

1. A word that is a single letter/sign with a whole-word meaning becomes that
   word (م -> میں, ن -> نہیں, بھ -> بھی ...).
2. A word starting with dot 6 followed by listed letters is a compound
   contraction (dot 6 + ب -> بلکہ).
3. Inside a word, a prefix cell (dots 5, 4-5, 4-5-6, 4-6 or 5-6) followed by a
   letter with an entry in that column becomes the listed word part
   (dot 5 + ن -> نظر, dots 4-6 + ن -> ترین). Dot 5 + ز stays ژ, and dots 5-6
   with no entry for the next letter stay ں.
4. A whole word spelled exactly like a listed abbreviation is expanded
   (ات -> اب تک).
5. The number sign starts a number (# ب ا -> ۲۱), except before the letters
   of the number-sign compound table (# س -> ساتھ).
"""

import json
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

from src.mapping.urdu_braille_mapping import (
    BRAILLE_TO_URDU_LETTERS,
    BRAILLE_TO_URDU_NUMBERS,
    BRAILLE_TO_URDU_PUNCTUATION,
    SILENT_PATTERNS,
    BRAILLE_TO_URDU_TWO_CELL,
    NUMBER_SIGN,
    UNKNOWN_CHAR,
)

Pattern = Tuple[int, ...]
DATA_FILE = Path(__file__).resolve().parent / "data" / "grade2_contractions.json"


def _parse_pattern(text: str) -> Pattern:
    return tuple(sorted(int(p) for p in text.split("-")))


@lru_cache(maxsize=1)
def load_grade2() -> Dict[str, object]:
    raw = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    signs = {_parse_pattern(k): v for k, v in raw["signs"].items()}
    prefixed = {_parse_pattern(k): v for k, v in raw["prefixed"].items()}
    return {
        "signs": signs,
        "grade2_signs": {_parse_pattern(k): v for k, v in raw.get("grade2_signs", {}).items()},
        "whole_word": raw["whole_word"],
        "prefixed": prefixed,
        "dot6": {tuple(k): v for k, v in raw["dot6_compound"].items()},
        "abbreviations": {tuple(k): v for k, v in raw["abbreviations"].items()},
        "number_compound": raw.get("number_sign_compound", {}),
    }


def grade2_patterns() -> List[Pattern]:
    """Extra single-cell patterns that are meaningful in Grade 2."""
    data = load_grade2()
    return list(data["signs"]) + list(data["grade2_signs"]) + list(data["prefixed"]) + [(6,)]


def _token(pattern: Pattern, signs: Dict[Pattern, str]) -> str:
    if pattern in SILENT_PATTERNS:
        return ""
    return (BRAILLE_TO_URDU_LETTERS.get(pattern) or signs.get(pattern)
            or BRAILLE_TO_URDU_PUNCTUATION.get(pattern) or UNKNOWN_CHAR)


def decode_grade2_word(patterns: Sequence[Sequence[int]]) -> List[str]:
    """Decodes one word. Returns one string per input cell (cells consumed by
    a contraction yield ''), so callers keep cells and text aligned."""
    data = load_grade2()
    signs, prefixed = {**data["signs"], **data["grade2_signs"]}, data["prefixed"]
    cells = [tuple(sorted(set(p))) for p in patterns]
    n = len(cells)
    if n == 0:
        return []
    # Numbers: the number sign makes the following a-j cells digits.
    if cells[0] == NUMBER_SIGN:
        # Number sign + certain letters is a word (# س -> ساتھ), not a number.
        if n >= 2 and cells[1] not in BRAILLE_TO_URDU_NUMBERS:
            letter = _token(cells[1], signs)
            word = data["number_compound"].get(letter)
            if word:
                rest = decode_grade2_word(cells[2:]) if n > 2 else []
                return [word, ""] + rest
        out = [""]
        i = 1
        while i < n and cells[i] in BRAILLE_TO_URDU_NUMBERS:
            out.append(BRAILLE_TO_URDU_NUMBERS[cells[i]])
            i += 1
        return out + (decode_grade2_word(cells[i:]) if i < n else [])

    tokens = [_token(p, signs) for p in cells]

    # Rule 1: single-cell whole words.
    if n == 1:
        return [data["whole_word"].get(tokens[0], tokens[0])]

    # Rule 2: dot 6 + letters.
    if cells[0] == (6,):
        word = data["dot6"].get(tuple(tokens[1:]))
        if word:
            return [word] + [""] * (n - 1)

    # Rule 4 (checked before splitting into parts): abbreviations.
    word = data["abbreviations"].get(tuple(tokens))
    if word:
        return [word] + [""] * (n - 1)

    # Rule 3: prefix cell + letter, else Grade 1 letters (with two-cell ژ).
    out: List[str] = []
    i = 0
    while i < n:
        if i + 1 < n:
            pair = BRAILLE_TO_URDU_TWO_CELL.get((cells[i], cells[i + 1]))
            if pair:
                out.extend([pair, ""])
                i += 2
                continue
            column = prefixed.get(cells[i])
            if column and tokens[i + 1] in column:
                out.extend([column[tokens[i + 1]], ""])
                i += 2
                continue
        out.append(tokens[i])
        i += 1
    return out


def decode_grade2_line(patterns: Sequence[Sequence[int]], space_before: Sequence[bool]) -> List[str]:
    """Splits a line into words at spaces and decodes each word."""
    out: List[str] = []
    start = 0
    for i in range(1, len(patterns) + 1):
        if i == len(patterns) or space_before[i]:
            out.extend(decode_grade2_word(patterns[start:i]))
            start = i
    return out
