from scripts.export_app_data import OUT, build


def test_exported_app_tables_are_current():
    assert OUT.read_text(encoding="utf-8") == build(), "run: python scripts/export_app_data.py"
