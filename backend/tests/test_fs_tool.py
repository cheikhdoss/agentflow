import json
from pathlib import Path

from app.schemas import FsConfig
from app.tools.fs_tool import fabrique_fs


def test_fs_droits_par_defaut_et_lecture(tmp_path: Path):
    (tmp_path / "rapport.txt").write_text("Bonjour M2GL", encoding="utf-8")
    (tmp_path / "notes.xlsx").write_bytes(b"fake")

    outils = {o.name: o for o in fabrique_fs(FsConfig(root=str(tmp_path)))}
    # Par defaut : allow_write=False et allow_delete=False -> 2 outils seulement
    assert set(outils.keys()) == {"fs_lister", "fs_lire_texte"}

    liste = json.loads(outils["fs_lister"].invoke({"dossier": ".", "motif": "*.txt"}))
    assert [e["nom"] for e in liste] == ["rapport.txt"]

    contenu = outils["fs_lire_texte"].invoke({"fichier": "rapport.txt"})
    assert contenu == "Bonjour M2GL"


def test_fs_limite_20_ko_et_extensions(tmp_path: Path):
    gros = tmp_path / "gros.txt"
    gros.write_text("A" * 25_000, encoding="utf-8")
    (tmp_path / "secret.py").write_text("print(1)", encoding="utf-8")

    outils = {o.name: o for o in fabrique_fs(FsConfig(root=str(tmp_path)))}

    contenu = outils["fs_lire_texte"].invoke({"fichier": "gros.txt"})
    assert "[contenu tronque a 20 Ko]" in contenu

    refus = outils["fs_lire_texte"].invoke({"fichier": "secret.py"})
    assert "Extension '.py' refusee" in refus


def test_fs_ecriture_deplacement_et_bac_a_sable(tmp_path: Path):
    outils = {
        o.name: o
        for o in fabrique_fs(
            FsConfig(root=str(tmp_path), allow_write=True, allow_delete=False)
        )
    }
    assert "fs_supprimer" not in outils
    assert {"fs_ecrire_texte", "fs_creer_dossier", "fs_deplacer"}.issubset(outils.keys())

    assert "Dossier cree" in outils["fs_creer_dossier"].invoke({"dossier": "archives"})
    assert "Fichier ecrit" in outils["fs_ecrire_texte"].invoke(
        {"fichier": "ancien.csv", "contenu": "a,b\n1,2\n"}
    )
    assert "Deplace" in outils["fs_deplacer"].invoke(
        {"source": "ancien.csv", "destination": "archives/ancien.csv"}
    )
    assert (tmp_path / "archives" / "ancien.csv").exists()

    # Tentative d'evasion
    evasion = outils["fs_deplacer"].invoke(
        {"source": "archives/ancien.csv", "destination": "../dehors.csv"}
    )
    assert evasion.startswith("Erreur : Chemin hors du dossier autorise")


def test_fs_lecture_pdf_et_docx(tmp_path: Path):
    import zipfile

    # Minimal valid PDF containing "Rapport M2GL PDF"
    pdf_bytes = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n"
        b"4 0 obj << /Length 44 >> stream\n"
        b"BT /F1 12 Tf 20 80 Td (Rapport M2GL PDF) Tj ET\n"
        b"endstream endobj\n"
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
        b"xref\n0 6\n"
        b"0000000000 65535 f \n"
        b"0000000009 00000 n \n"
        b"0000000058 00000 n \n"
        b"0000000115 00000 n \n"
        b"0000000241 00000 n \n"
        b"0000000335 00000 n \n"
        b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n405\n%%EOF\n"
    )
    (tmp_path / "sujet.pdf").write_bytes(pdf_bytes)

    # Minimal valid DOCX
    docx_path = tmp_path / "memo.docx"
    with zipfile.ZipFile(docx_path, "w") as zf:
        zf.writestr(
            "word/document.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Synthese Word M2GL</w:t></w:r></w:p></w:body></w:document>",
        )

    outils = {o.name: o for o in fabrique_fs(FsConfig(root=str(tmp_path)))}
    txt_pdf = outils["fs_lire_texte"].invoke({"fichier": "sujet.pdf"})
    assert "Rapport M2GL PDF" in txt_pdf

    txt_docx = outils["fs_lire_texte"].invoke({"fichier": "memo.docx"})
    assert "Synthese Word M2GL" in txt_docx
