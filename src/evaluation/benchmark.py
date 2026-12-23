"""Repeatable recognition-quality measurements.

The recognizer works on Urdu (right-to-left) text, but the metrics below are
intentionally character based.  This measures transcription quality without
pretending a visually similar, but differently ordered, string is correct.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, asdict
from typing import Dict


def normalize_urdu_text(text: str) -> str:
    """Normalise harmless formatting differences before scoring.

    Newlines and repeated spaces are layout rather than transcription errors
    for the current recognizer.  We deliberately do *not* normalise letters:
    a changed Urdu character must remain an error in the benchmark.
    """
    return re.sub(r"\s+", " ", text.strip())


def levenshtein_distance(reference: str, hypothesis: str) -> int:
    """Return edit distance using O(min(len(reference), len(hypothesis))) memory."""
    if len(reference) < len(hypothesis):
        reference, hypothesis = hypothesis, reference
    previous = list(range(len(hypothesis) + 1))
    for i, expected in enumerate(reference, start=1):
        current = [i]
        for j, actual in enumerate(hypothesis, start=1):
            current.append(min(
                current[-1] + 1,
                previous[j] + 1,
                previous[j - 1] + (expected != actual),
            ))
        previous = current
    return previous[-1]


@dataclass(frozen=True)
class RecognitionMetrics:
    reference_characters: int
    hypothesis_characters: int
    edit_distance: int
    character_accuracy_percent: float
    reference_words: int
    exact_word_matches: int
    word_accuracy_percent: float

    def as_dict(self) -> Dict[str, float | int]:
        return asdict(self)


def measure_transcription(reference: str, hypothesis: str) -> RecognitionMetrics:
    reference = normalize_urdu_text(reference)
    hypothesis = normalize_urdu_text(hypothesis)
    distance = levenshtein_distance(reference, hypothesis)
    denominator = max(len(reference), len(hypothesis), 1)

    reference_words = reference.split()
    hypothesis_words = hypothesis.split()
    aligned = zip(reference_words, hypothesis_words)
    exact_matches = sum(expected == actual for expected, actual in aligned)
    word_denominator = max(len(reference_words), len(hypothesis_words), 1)

    return RecognitionMetrics(
        reference_characters=len(reference),
        hypothesis_characters=len(hypothesis),
        edit_distance=distance,
        character_accuracy_percent=round(100 * (1 - distance / denominator), 2),
        reference_words=len(reference_words),
        exact_word_matches=exact_matches,
        word_accuracy_percent=round(100 * exact_matches / word_denominator, 2),
    )


@dataclass(frozen=True)
class BenchmarkResult:
    """Short summary used by scripts/evaluate_real_sample.py."""
    character_accuracy: float
    word_accuracy: float
    edit_distance: int
    details: RecognitionMetrics


def evaluate(reference: str, hypothesis: str) -> BenchmarkResult:
    metrics = measure_transcription(reference, hypothesis)
    return BenchmarkResult(
        character_accuracy=metrics.character_accuracy_percent,
        word_accuracy=metrics.word_accuracy_percent,
        edit_distance=metrics.edit_distance,
        details=metrics,
    )
