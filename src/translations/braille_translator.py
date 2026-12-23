"""
Braille Translator with Isolated Output Formatting.
"""

from src.mapping.urdu_braille_mapping import map_braille_to_urdu


def translate_cells_to_urdu(cells_and_patterns):
    urdu_chars = []
    for pattern in cells_and_patterns:
        char = map_braille_to_urdu(pattern)
        if char:
            urdu_chars.append(char)

    # Use space + ZWNJ to break any cursive ligation completely
    return " \u200c ".join(urdu_chars)