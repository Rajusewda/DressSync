"""Unit tests for helpers that import SQLAlchemy models (no database needed)."""
from app.services.catalog import escape_like
from app.services.order_service import item_signature


def test_like_escaping_neutralises_wildcards():
    assert escape_like("50%_off\\") == "50\\%\\_off\\\\"
    assert escape_like("plain") == "plain"


def test_item_signature_ignores_order_but_not_quantity_or_variant():
    a = [("p1", 1, "M", ""), ("p2", 2, None, "Red")]
    assert item_signature(a) == item_signature(list(reversed(a)))
    assert item_signature(a) != item_signature([("p1", 2, "M", ""), ("p2", 2, None, "Red")])
    assert item_signature(a) != item_signature([("p1", 1, "L", ""), ("p2", 2, None, "Red")])
