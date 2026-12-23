import pytest
from src.mapping.urdu_braille_mapping import map_braille_to_urdu, map_urdu_to_braille

def test_single_character_mappings():
    assert map_braille_to_urdu((1,)) == "ا"
    assert map_braille_to_urdu((1, 2)) == "ب"
    assert map_braille_to_urdu((1, 3)) == "ک"

def test_unordered_tuple_input():
    # Order should not matter (1, 3) vs (3, 1)
    assert map_braille_to_urdu((3, 1)) == "ک"

def test_invalid_pattern():
    assert map_braille_to_urdu((3, 4, 5, 1, 2, 6, 9)) == "؟"

def test_reverse_mapping():
    assert map_urdu_to_braille("ا") == (1,)
    assert map_urdu_to_braille("ک") == (1, 3)

def test_every_letter_has_a_distinct_code():
    from src.mapping.urdu_braille_mapping import BRAILLE_TO_URDU_LETTERS
    letters = list(BRAILLE_TO_URDU_LETTERS.values())
    assert len(letters) == len(set(letters))
    # پ and گ used to share 1-2-3-4, which made پ unreadable.
    assert map_urdu_to_braille("پ") == (1, 2, 3, 4)
    assert map_urdu_to_braille("گ") == (1, 2, 4, 5)


def test_two_cell_zhay_is_joined():
    from src.mapping.urdu_braille_mapping import map_cells_to_urdu
    assert map_cells_to_urdu([(1, 3, 5, 6), (5,), (1, 3, 5, 6), (2, 3, 4)]) == ["ز", "ژ", "", "س"]


def test_number_sign_reads_digits():
    from src.mapping.urdu_braille_mapping import map_cells_to_urdu
    assert map_cells_to_urdu([(3, 4, 5, 6), (1, 2), (1,), (2, 3, 4)]) == ["", "۲", "۱", "س"]


def test_punctuation_and_silent_dot6():
    from src.mapping.urdu_braille_mapping import map_cells_to_urdu
    # فون: then a number; dot 6 alone is a silent mark (مرتب on the NBF page).
    assert map_cells_to_urdu([(2, 5), (3, 4, 5, 6), (2, 4, 5)]) == [":", "", "۰"]
    assert map_cells_to_urdu([(1, 3, 4), (1, 2, 3, 5), (6,), (2, 3, 4, 5), (1, 2)]) == ["م", "ر", "", "ت", "ب"]
    assert map_cells_to_urdu([(2, 5, 6)]) == ["۔"]
