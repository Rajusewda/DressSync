"""Static checks on the Alembic scripts. They need no database and run anywhere.

They exist because of a real incident: revision 98e19da5f5ba contained an unconditional
DROP TABLE of a table no migration ever created (broke fresh installs, destroyed a backup).
"""
import ast
import glob
import os
import re

import pytest

VERSIONS = os.path.join(os.path.dirname(__file__), "..", "alembic", "versions")
FILES = sorted(glob.glob(os.path.join(VERSIONS, "*.py")))


def _read(path):
    with open(path, encoding="utf-8-sig") as handle:
        return handle.read()


def _revisions():
    revisions = {}
    for path in FILES:
        tree = ast.parse(_read(path))
        values = {}
        for node in tree.body:
            target = None
            if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
                target, value = node.targets[0].id, node.value
            elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
                target, value = node.target.id, node.value
            if target in ("revision", "down_revision") and isinstance(value, ast.Constant):
                values[target] = value.value
        revisions[values["revision"]] = (values.get("down_revision"), path)
    return revisions


def test_chain_is_linear_with_a_single_head_and_single_root():
    revs = _revisions()
    assert len(revs) == len(FILES), "duplicate revision ids"
    parents = {r: p for r, (p, _) in revs.items()}
    roots = [r for r, p in parents.items() if p is None]
    assert len(roots) == 1
    for parent in filter(None, parents.values()):
        assert parent in revs, f"missing parent revision {parent}"
    children = {}
    for r, p in parents.items():
        children.setdefault(p, []).append(r)
    assert all(len(v) == 1 for v in children.values()), "branching in the migration history"
    heads = [r for r in revs if r not in children]
    assert len(heads) == 1
    # walk the whole chain from the root
    seen, current = [], roots[0]
    while current:
        seen.append(current)
        current = children.get(current, [None])[0]
    assert len(seen) == len(revs)


def _executable(path, func):
    tree = ast.parse(_read(path))
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == func:
            return node
    return None


@pytest.mark.parametrize("path", FILES, ids=[os.path.basename(p)[:12] for p in FILES])
def test_every_revision_defines_upgrade_and_downgrade(path):
    assert _executable(path, "upgrade") is not None
    assert _executable(path, "downgrade") is not None


@pytest.mark.parametrize("path", FILES, ids=[os.path.basename(p)[:12] for p in FILES])
def test_upgrade_never_drops_tables_or_deletes_data(path):
    upgrade = _executable(path, "upgrade")
    source = ast.unparse(upgrade)
    assert "drop_table" not in source, "upgrade() must not drop tables"
    assert not re.search(r"\b(DELETE\s+FROM|TRUNCATE|DROP\s+TABLE)\b", source, re.I)


def test_backup_table_is_never_touched_by_executable_code():
    for path in FILES:
        for func in ("upgrade", "downgrade"):
            node = _executable(path, func)
            assert "product_embeddings_backup_vc_test" not in ast.unparse(node), (
                f"{os.path.basename(path)}:{func} touches the manual backup table")


@pytest.mark.parametrize("path", FILES, ids=[os.path.basename(p)[:12] for p in FILES])
def test_names_used_in_downgrade_are_imported(path):
    """Regression: the old downgrade used `pgvector` without importing it (NameError)."""
    tree = ast.parse(_read(path))
    imported = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.update((a.asname or a.name).split(".")[0] for a in node.names)
        elif isinstance(node, ast.ImportFrom):
            imported.update(a.asname or a.name for a in node.names)
    for func in ("upgrade", "downgrade"):
        used = {n.id for n in ast.walk(_executable(path, func)) if isinstance(n, ast.Name)}
        for module in ("pgvector", "sa", "op"):
            if module in used:
                assert module in imported, f"{os.path.basename(path)}:{func} uses {module} without importing it"


def test_pgvector_extension_is_created_before_the_vector_table():
    source = _read(os.path.join(VERSIONS, "0ab9ef3ac03b_add_product_embeddings_table.py"))
    assert source.index("CREATE EXTENSION IF NOT EXISTS vector") < source.index("create_table('product_embeddings'")
