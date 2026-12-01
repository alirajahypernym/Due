"""Evaluating conditions against answers.

Every condition in Due's library is EQUAL_TO, joined with AND. Answers
compare as lower-cased text: booleans as "true"/"false", a choice by its
label. Against a question that isn't yes/no or a choice, "true" means
"answered" and "false" means "left empty" (an exact match there could never
hold). A condition naming a question that isn't answered never holds."""

from .models import QuestionType


def as_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, list):
        return ",".join(as_text(v) for v in value)
    if isinstance(value, dict):
        return str(value.get("amount") or value.get("text") or "")
    return str(value).strip()


def holds(condition: dict, values: dict, qtypes: dict) -> bool:
    """`values`: question id -> value (one document or the project)."""
    qid = condition.get("question_id")
    if not qid:
        return True
    expected = condition.get("answer")
    if condition.get("answer_is_ref"):
        expected = as_text(values.get(expected))
    expected = (as_text(expected) if expected is not None else "").lower()
    actual = values.get(qid)
    qtype = qtypes.get(qid)
    if qtype not in (QuestionType.BOOL, QuestionType.SINGLE_CHOICE, QuestionType.MULTI_CHOICES, None) and expected in ("true", "false"):
        answered = as_text(actual) != ""
        return answered if expected == "true" else not answered
    if actual is None:
        return False
    if isinstance(actual, list):
        return expected in [as_text(v).lower() for v in actual]
    return as_text(actual).lower() == expected


def all_hold(conditions: list[dict], values: dict, qtypes: dict) -> bool:
    real = [c for c in conditions if c.get("question_id")]
    return bool(real) and all(holds(c, values, qtypes) for c in real)
