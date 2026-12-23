"""
Standardized Urdu Grade-1 Braille Mapping Engine.

Codes follow the Urdu Basic Braille (Grade I) chart in
dataset/grade1/printed/Grade1.png and were checked against the embossed sheet
photographed in dataset/grade1/. Dots are numbered in the usual way, as read
from the embossed (front) side: 1-2-3 down the left column, 4-5-6 down the
right column. Urdu Braille is read left to right on the paper.

Where chart and sheet disagree we follow the sheet: the chart prints ڑ as
1-2-3-4-5, which is ق's code, while the sheet embosses ڑ as 1-2-4-5-6.
"""

from typing import Dict, List, Optional, Sequence, Tuple

Pattern = Tuple[int, ...]

UNKNOWN_CHAR = "؟"

# Single-cell letters
BRAILLE_TO_URDU_LETTERS: Dict[Pattern, str] = {
    (1,): "ا",                 # Alif
    (3, 4, 5): "آ",            # Alif madda
    (1, 2): "ب",               # Bay
    (1, 2, 3, 4): "پ",         # Pay
    (2, 3, 4, 5): "ت",         # Tay
    (2, 4, 6): "ٹ",            # Ttay
    (1, 4, 5, 6): "ث",         # Say
    (2, 4, 5): "ج",            # Jeem
    (1, 4): "چ",               # Chay
    (1, 5, 6): "ح",            # Hay
    (1, 3, 4, 6): "خ",         # Khay
    (1, 4, 5): "د",            # Dal
    (3, 4, 6): "ڈ",            # Ddal
    (2, 3, 4, 6): "ذ",         # Zal
    (1, 2, 3, 5): "ر",         # Ray
    (1, 2, 4, 5, 6): "ڑ",      # Rray
    (1, 3, 5, 6): "ز",         # Zay
    (2, 3, 4): "س",            # Seen
    (1, 4, 6): "ش",            # Sheen
    (1, 2, 3, 4, 6): "ص",      # Swad
    (1, 2, 4, 6): "ض",         # Zwad
    (2, 3, 4, 5, 6): "ط",      # Toay
    (1, 2, 3, 4, 5, 6): "ظ",   # Zoay
    (1, 2, 3, 5, 6): "ع",      # Ain
    (1, 2, 6): "غ",            # Ghain
    (1, 2, 4): "ف",            # Fay
    (1, 2, 3, 4, 5): "ق",      # Qaf
    (1, 3): "ک",               # Kaf
    (1, 2, 4, 5): "گ",         # Gaf
    (1, 2, 3): "ل",            # Lam
    (1, 3, 4): "م",            # Meem
    (1, 3, 4, 5): "ن",         # Noon
    (5, 6): "ں",               # Noon ghunna
    (2, 4, 5, 6): "و",         # Wao
    (1, 2, 5): "ہ",            # Gol Hay
    (2, 3, 6): "ھ",            # Do-chashmi Hay
    (3,): "ء",                 # Hamza
    (2, 4): "ی",               # Chhoti Yay
    (3, 4): "ے",               # Badi Yay
}

# Letters written with two cells: (prefix cell, base cell) -> letter
BRAILLE_TO_URDU_TWO_CELL: Dict[Tuple[Pattern, Pattern], str] = {
    ((5,), (1, 3, 5, 6)): "ژ",  # Zhay = dot 5 + Zay
}

# Number Mappings
BRAILLE_TO_URDU_NUMBERS: Dict[Pattern, str] = {
    (1,): "۱",             # 1
    (1, 2): "۲",          # 2
    (1, 4): "۳",          # 3
    (1, 4, 5): "۴",       # 4
    (1, 5): "۵",          # 5
    (1, 2, 4): "۶",       # 6
    (1, 2, 4, 5): "۷",    # 7
    (1, 2, 5): "۸",       # 8
    (2, 4): "۹",          # 9
    (2, 4, 5): "۰",       # 0
}

# Standard Braille number sign: following cells a-j are digits 1-0.
NUMBER_SIGN: Pattern = (3, 4, 5, 6)

# Punctuation, decoded only (not used to resolve lone columns).
BRAILLE_TO_URDU_PUNCTUATION: Dict[Pattern, str] = {
    (2, 5): ":",       # colon, e.g. "فون:" on the NBF title page
    (2, 5, 6): "۔",    # full stop
}

# Cells that change the next letter but are not read aloud. Dot 6 alone
# appears on the NBF title page before ت in مرتب and before س in اسد, where
# the spoken transcript has nothing; it is most likely a diacritic sign.
SILENT_PATTERNS = frozenset({(6,)})

URDU_TO_BRAILLE: Dict[str, Tuple[int, ...]] = {v: k for k, v in BRAILLE_TO_URDU_LETTERS.items()}
URDU_TO_BRAILLE_CELLS: Dict[str, Tuple[Pattern, ...]] = {
    **{v: (k,) for k, v in BRAILLE_TO_URDU_LETTERS.items()},
    **{v: k for k, v in BRAILLE_TO_URDU_TWO_CELL.items()},
}

# Every pattern that starts a known letter; used by the detector to decide
# whether a lone column of dots is the left or right half of a cell.
KNOWN_PATTERNS = frozenset(
    list(BRAILLE_TO_URDU_LETTERS) + [prefix for prefix, _ in BRAILLE_TO_URDU_TWO_CELL] + [NUMBER_SIGN]
)


def _normalize(dot_pattern: Sequence[int]) -> Pattern:
    return tuple(sorted(set(dot_pattern)))


def map_braille_to_urdu(dot_pattern: Tuple[int, ...], is_number_mode: bool = False) -> str:
    sorted_pattern = _normalize(dot_pattern)
    if is_number_mode:
        res = BRAILLE_TO_URDU_NUMBERS.get(sorted_pattern, None)
        if res:
            return res
    if sorted_pattern in SILENT_PATTERNS:
        return ""
    return (BRAILLE_TO_URDU_LETTERS.get(sorted_pattern)
            or BRAILLE_TO_URDU_PUNCTUATION.get(sorted_pattern, UNKNOWN_CHAR))


def map_cells_to_urdu(patterns: Sequence[Sequence[int]]) -> List[str]:
    """Decodes a left-to-right run of cells, joining two-cell letters (e.g. ژ).

    Returns one entry per input cell; the second cell of a two-cell letter
    yields an empty string, so callers can keep cells and characters aligned.
    """
    normalized = [_normalize(p) for p in patterns]
    out: List[str] = []
    i = 0
    while i < len(normalized):
        if normalized[i] == NUMBER_SIGN:
            out.append("")
            i += 1
            while i < len(normalized) and normalized[i] in BRAILLE_TO_URDU_NUMBERS:
                out.append(BRAILLE_TO_URDU_NUMBERS[normalized[i]])
                i += 1
            continue
        if i + 1 < len(normalized):
            pair = BRAILLE_TO_URDU_TWO_CELL.get((normalized[i], normalized[i + 1]))
            if pair:
                out.extend([pair, ""])
                i += 2
                continue
        out.append(map_braille_to_urdu(normalized[i]))
        i += 1
    return out


def map_urdu_to_braille(urdu_char: str) -> Optional[Tuple[int, ...]]:
    return URDU_TO_BRAILLE.get(urdu_char, None)
