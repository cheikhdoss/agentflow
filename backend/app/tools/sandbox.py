import logging
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger("agentflow.tools")
WORKSPACE_LOCK = threading.RLock()


def sauvegarder_classeur_atomique(classeur: Any, cible: Path) -> None:
    """Enregistre un classeur openpyxl via un fichier temporaire puis remplacement atomique."""
    cible.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_nom = tempfile.mkstemp(prefix=".tmp_", suffix=".xlsx", dir=str(cible.parent))
    os.close(fd)
    tmp_chemin = Path(tmp_nom)
    try:
        classeur.save(tmp_chemin)
        classeur.close()
        os.replace(tmp_chemin, cible)
    except Exception:
        try:
            classeur.close()
        except Exception:
            pass
        tmp_chemin.unlink(missing_ok=True)
        raise


def extraire_texte_document(cible: Path, max_octets: int) -> tuple[str, bool, dict[str, Any]]:
    """Extrait le texte d'un document (.pdf, .docx ou texte brut) dans la limite max_octets."""
    ext = cible.suffix.lower()

    if ext == ".pdf":
        from pypdf import PdfReader

        lecteur = PdfReader(str(cible))
        pages_texte: list[str] = []
        for idx, page in enumerate(lecteur.pages, start=1):
            contenu_page = (page.extract_text() or "").strip()
            if contenu_page:
                pages_texte.append(f"--- Page {idx} ---\n{contenu_page}")
        texte_complet = "\n\n".join(pages_texte)
        brut = texte_complet.encode("utf-8")
        tronque = len(brut) > max_octets
        texte = brut[:max_octets].decode("utf-8", errors="ignore")
        return texte, tronque, {"pageCount": len(lecteur.pages)}

    if ext == ".docx":
        import xml.etree.ElementTree as ET
        import zipfile

        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paragraphes: list[str] = []
        with zipfile.ZipFile(cible) as zf:
            if "word/document.xml" in zf.namelist():
                racine_xml = ET.fromstring(zf.read("word/document.xml"))
                for p in racine_xml.findall(".//w:p", ns):
                    morceaux = [t.text for t in p.findall(".//w:t", ns) if t.text]
                    if morceaux:
                        paragraphes.append("".join(morceaux))
        texte_complet = "\n".join(paragraphes)
        brut = texte_complet.encode("utf-8")
        tronque = len(brut) > max_octets
        texte = brut[:max_octets].decode("utf-8", errors="ignore")
        return texte, tronque, {}

    donnees = cible.read_bytes()
    tronque = len(donnees) > max_octets
    texte = donnees[:max_octets].decode("utf-8", errors="replace")
    return texte, tronque, {}


def chemin_sur(racine: Path, relatif: str) -> Path:
    """Resout un chemin relatif sous racine et bloque toute sortie du bac a sable."""
    racine_resolue = racine.resolve()
    cible = (racine_resolue / relatif).resolve()
    if not cible.is_relative_to(racine_resolue):
        raise ValueError(f"Chemin hors du dossier autorise : {relatif}")
    return cible


def verifier_extension(chemin: Path, extensions_autorisees: list[str]) -> None:
    """Verifie que l'extension du fichier figure dans la liste blanche."""
    ext = chemin.suffix.lower()
    autorisees = [e.lower() for e in extensions_autorisees]
    if ext not in autorisees:
        raise ValueError(
            f"Extension '{ext}' refusee. Extensions autorisees : {autorisees}"
        )


def journaliser_appel(
    fonction: str,
    arguments: dict[str, Any],
    debut: float,
    resultat: str,
    workflow_id: str = "-",
    run_id: str = "-",
) -> None:
    """Journalise chaque appel d'outil avec sa duree et un apercu du resultat."""
    duree_ms = round((time.perf_counter() - debut) * 1000, 2)
    apercu = resultat[:120].replace("\n", " ")
    logger.info(
        "workflow=%s run=%s tool=%s args=%s duree_ms=%s resultat=%s",
        workflow_id,
        run_id,
        fonction,
        arguments,
        duree_ms,
        apercu,
    )
