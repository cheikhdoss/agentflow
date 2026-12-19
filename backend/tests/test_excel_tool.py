import json
from pathlib import Path

from openpyxl import Workbook

from app.schemas import ExcelConfig
from app.tools.excel_tool import fabrique_excel


def creer_notes_test(dossier: Path) -> Path:
    chemin = dossier / "notes.xlsx"
    wb = Workbook()
    ws = wb.active
    ws.title = "Maths"
    ws.append(["Etudiant", "Note"])
    ws.append(["Awa", 16])
    ws.append(["Moussa", 14])
    wb.save(chemin)
    wb.close()
    return chemin


def test_lecture_et_liste_feuilles(tmp_path: Path):
    creer_notes_test(tmp_path)
    outils = {o.name: o for o in fabrique_excel(ExcelConfig(root=str(tmp_path), allow_write=False))}

    # Quand allow_write=False, seules les 2 fonctions de lecture sont exposees
    assert set(outils.keys()) == {"excel_lister_feuilles", "excel_lire_plage"}

    feuilles = json.loads(outils["excel_lister_feuilles"].invoke({"fichier": "notes.xlsx"}))
    assert feuilles[0]["feuille"] == "Maths"
    assert feuilles[0]["lignes"] == 3

    plage = json.loads(
        outils["excel_lire_plage"].invoke({"fichier": "notes.xlsx", "feuille": "Maths", "plage": "A1:B3"})
    )
    assert plage == [["Etudiant", "Note"], ["Awa", 16], ["Moussa", 14]]


def test_ecriture_ajout_et_creation(tmp_path: Path):
    creer_notes_test(tmp_path)
    outils = {o.name: o for o in fabrique_excel(ExcelConfig(root=str(tmp_path), allow_write=True))}
    assert len(outils) == 5

    res_ecrit = outils["excel_ecrire_cellules"].invoke(
        {"fichier": "notes.xlsx", "feuille": "Maths", "cellules": {"C1": "Mention", "C2": "TB"}}
    )
    assert "2 cellule(s)" in res_ecrit

    res_ajout = outils["excel_ajouter_feuille"].invoke(
        {"fichier": "notes.xlsx", "nom": "Physique", "en_tetes": ["Etudiant", "Note"]}
    )
    assert "ajoutee" in res_ajout

    res_creer = outils["excel_creer_classeur"].invoke(
        {"fichier": "resultats.xlsx", "feuilles": {"Classement": ["Rang", "Etudiant", "Moyenne"]}}
    )
    assert "Classeur cree" in res_creer
    assert (tmp_path / "resultats.xlsx").exists()


def test_bac_a_sable_bloque_evasion(tmp_path: Path):
    creer_notes_test(tmp_path)
    outils = {o.name: o for o in fabrique_excel(ExcelConfig(root=str(tmp_path), allow_write=True))}

    # Tentative via ../
    res_parent = outils["excel_lister_feuilles"].invoke({"fichier": "../secret.xlsx"})
    assert res_parent.startswith("Erreur : Chemin hors du dossier autorise")

    # Tentative via chemin absolu
    res_absolu = outils["excel_lire_plage"].invoke(
        {"fichier": "C:/Windows/win.ini", "feuille": "Maths", "plage": "A1:A1"}
    )
    assert res_absolu.startswith("Erreur : Chemin hors du dossier autorise")

    # Feuille inconnue -> message lisible, pas de crash
    res_feuille = outils["excel_lire_plage"].invoke(
        {"fichier": "notes.xlsx", "feuille": "Inconnue", "plage": "A1:A2"}
    )
    assert "Feuille inconnue : Inconnue" in res_feuille


def test_ecritures_paralleles_ne_corrompent_pas_le_zip_excel(tmp_path: Path):
    from concurrent.futures import ThreadPoolExecutor
    import zipfile
    from openpyxl import load_workbook

    chemin = tmp_path / "multi.xlsx"
    wb = Workbook()
    ws1 = wb.active
    ws1.title = "Maths"
    ws1.append(["Etudiant", "Note"])
    ws1.append(["Awa", 16])
    for nom in ("IA", "GL"):
        ws = wb.create_sheet(title=nom)
        ws.append(["Etudiant", "Note"])
        ws.append(["Awa", 15])
    wb.save(chemin)
    wb.close()

    outils = {o.name: o for o in fabrique_excel(ExcelConfig(root=str(tmp_path), allow_write=True))}
    ecrire = outils["excel_ecrire_cellules"]

    def maj(feuille: str, valeur: str) -> str:
        return ecrire.invoke({"fichier": "multi.xlsx", "feuille": feuille, "cellules": {"C1": "Moyenne", "C2": valeur}})

    with ThreadPoolExecutor(max_workers=3) as pool:
        resultats = list(pool.map(lambda args: maj(*args), [("Maths", "16.0"), ("IA", "15.5"), ("GL", "15.0")]))

    assert all(not r.startswith("Erreur") for r in resultats)
    with zipfile.ZipFile(chemin) as zf:
        assert zf.testzip() is None

    wb_check = load_workbook(chemin, data_only=True)
    try:
        assert wb_check["Maths"]["C2"].value == "16.0"
        assert wb_check["IA"]["C2"].value == "15.5"
        assert wb_check["GL"]["C2"].value == "15.0"
    finally:
        wb_check.close()
