from src.evaluation.benchmark import evaluate, levenshtein_distance, measure_transcription, normalize_urdu_text


def test_normalize_urdu_text_collapses_layout_whitespace():
    assert normalize_urdu_text("  اس\n  کی   کتاب ") == "اس کی کتاب"


def test_measure_transcription_reports_exact_match():
    metrics = measure_transcription("اس کی کتاب", "اس کی کتاب")
    assert metrics.character_accuracy_percent == 100.0
    assert metrics.word_accuracy_percent == 100.0
    assert metrics.edit_distance == 0


def test_measure_transcription_reports_character_error():
    metrics = measure_transcription("اس کی کتاب", "اس کی کباب")
    assert metrics.edit_distance == 1
    assert metrics.character_accuracy_percent < 100.0


def test_levenshtein_insert_delete():
    assert levenshtein_distance("کتاب", "کتب") == 1
    assert levenshtein_distance("", "ا") == 1


def test_evaluate_summary_matches_detailed_metrics():
    result = evaluate("اس کی کتاب", "اس کی کباب")
    assert result.edit_distance == 1
    assert result.character_accuracy == result.details.character_accuracy_percent
