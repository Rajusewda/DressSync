"""Infer the intended audience (women / men / kids / unisex) of a product.

The legacy catalogue has no gender column, so the /men, /women and /kids
collections could never match anything. This module is the single source of
truth for the keyword rules; the Alembic migration uses the same patterns
(PostgreSQL `\\y` == Python `\\b`) to back-fill existing rows.
"""
import re

AUDIENCES = ("women", "men", "kids", "unisex")

# Order matters: kids first ("girls"/"boys" belong here), then women, then men
# ("women" must be tested before "men").
KIDS_WORDS = ("kid", "kids", "boy", "boys", "girl", "girls", "baby", "babies",
              "toddler", "infant", "children", "child", "junior", "juniors")
WOMEN_WORDS = ("women", "woman", "womens", "womenswear", "ladies", "lady",
               "ladieswear", "female")
MEN_WORDS = ("men", "mens", "man", "menswear", "male", "gents")
UNISEX_WORDS = ("unisex",)

_WORD_GROUPS = (
    ("unisex", UNISEX_WORDS),
    ("kids", KIDS_WORDS),
    ("women", WOMEN_WORDS),
    ("men", MEN_WORDS),
)


def pattern_for(words: tuple[str, ...]) -> str:
    return r"\y(" + "|".join(words) + r")\y"


_COMPILED = [
    (name, re.compile(r"\b(" + "|".join(words) + r")\b", re.IGNORECASE))
    for name, words in _WORD_GROUPS
]


def infer_audience(*texts: str | None) -> str | None:
    haystack = " ".join(t for t in texts if t)
    if not haystack:
        return None
    for name, regex in _COMPILED:
        if regex.search(haystack):
            return name
    return None
