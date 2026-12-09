"""Export Custom Database (Masters + Baseline Nomor Induk + Wilayah Tree)
from local SQLite database into JSON seed files for Google Sheets & Google Drive.
"""

from __future__ import annotations

import json
import os
import sqlite3
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.join(ROOT_DIR, "local_app")
if APP_DIR not in sys.path:
    sys.path.insert(0, APP_DIR)

import db_init

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "seed_exports")


def export_all() -> dict:
    db_init.seed_all(force_reset=False)
    os.makedirs(OUT_DIR, exist_ok=True)
    conn = sqlite3.connect(db_init.DB_PATH)
    conn.row_factory = sqlite3.Row

    def fetch_table(tbl: str) -> list[dict]:
        return [dict(r) for r in conn.execute(f"SELECT * FROM {tbl} ORDER BY id")]

    seed_bundle = {
        "master_kaprodi": fetch_table("master_kaprodi"),
        "master_prodi": fetch_table("master_prodi"),
        "master_dosen": fetch_table("master_dosen"),
        "master_pejabat": fetch_table("master_pejabat"),
        "custom_masters": fetch_table("custom_masters"),
        "custom_master_items": fetch_table("custom_master_items"),
        "nomor_induk_surat": fetch_table("nomor_induk_surat"),
    }

    main_json = os.path.join(OUT_DIR, "custom_database_seed.json")
    with open(main_json, "w", encoding="utf-8") as f:
        json.dump(seed_bundle, f, ensure_ascii=False, indent=2)

    # Hierarchical compact tree for all 83,762 Wilayah rows (fast lookup in GAS Drive)
    wil_tree: dict[str, dict[str, dict[str, list[str]]]] = {}
    w_count = 0
    for prov, kab, kec, kel in conn.execute(
        "SELECT nama_prov, nama_kab, nama_kec, nama_kel FROM master_wilayah ORDER BY nama_prov, nama_kab, nama_kec, nama_kel"
    ):
        w_count += 1
        wil_tree.setdefault(prov, {}).setdefault(kab, {}).setdefault(kec, []).append(kel)

    wil_json = os.path.join(OUT_DIR, "wilayah_tree_seed.json")
    with open(wil_json, "w", encoding="utf-8") as f:
        json.dump(wil_tree, f, ensure_ascii=False, separators=(",", ":"))

    conn.close()
    return {
        "custom_database_seed": main_json,
        "custom_database_bytes": os.path.getsize(main_json),
        "wilayah_tree_seed": wil_json,
        "wilayah_tree_bytes": os.path.getsize(wil_json),
        "counts": {k: len(v) for k, v in seed_bundle.items()},
        "wilayah_rows": w_count,
    }


if __name__ == "__main__":
    print(json.dumps(export_all(), indent=2, ensure_ascii=False))
