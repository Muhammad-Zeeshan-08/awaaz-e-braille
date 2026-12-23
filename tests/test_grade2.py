from src.mapping.urdu_grade2 import decode_grade2_line, decode_grade2_word

M, N, A, R, S, T = (1, 3, 4), (1, 3, 4, 5), (1,), (1, 2, 3, 5), (2, 3, 4), (2, 3, 4, 5)


def test_single_letter_words_expand():
    assert decode_grade2_word([M]) == ["میں"]
    assert decode_grade2_word([N]) == ["نہیں"]
    assert decode_grade2_word([(2, 3)]) == ["بھی"]  # بھ sign


def test_prefix_dot_contractions():
    assert decode_grade2_word([(5,), M, A]) == ["میر", "", "ا"]          # میرا
    assert decode_grade2_word([(4, 6), N]) == ["ترین", ""]
    assert decode_grade2_word([(5,), (1, 3, 5, 6)]) == ["ژ", ""]        # dot 5 + ز stays ژ


def test_dot6_compound_and_abbreviation():
    assert decode_grade2_word([(6,), (1, 2)]) == ["بلکہ", ""]
    assert decode_grade2_word([A, T]) == ["اب تک", ""]


def test_numbers_and_number_sign_words():
    assert decode_grade2_word([(3, 4, 5, 6), (1, 2), (1,)]) == ["", "۲", "۱"]
    assert decode_grade2_word([(3, 4, 5, 6), S]) == ["ساتھ", ""]


def test_line_splits_words_at_spaces():
    cells = [M, (5,), R, A, M]
    spaces = [False, True, False, False, True]
    # "م" alone -> میں; "5 ر ا" -> روزا ... ; trailing "م" alone -> میں
    out = decode_grade2_line(cells, spaces)
    assert out[0] == "میں" and out[-1] == "میں"
