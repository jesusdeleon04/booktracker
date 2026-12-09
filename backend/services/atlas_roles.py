"""Atlas narrativo · unnamed figures in the book's Atlas (Bloque 5): a stage of «Leer libro».

services/atlas/roles.py finds the roles («la mujer» acting in several paragraphs). Here:
* a role that is already a name or another name of a card (the author linked it) is left alone;
* otherwise the author's cards with no mention in the text yet (a «Fia» the chapters never write) are ranked by the signals
  they share with the role, and each candidate gets a finding `posible_misma_entidad`, unconfirmed, with the counts, the rule
  and up to 3 quotes, asking whether they are the same. «Vincular» adds the role as another name of the card (atlas_store,
  logged and undoable, then the card is looked for again); Posponer and Descartar as always (a dismissal is remembered);
* with no candidate, the role becomes a card proposal: a character without a name, unconfirmed, method heuristica, with
  the rule in attrs — the author confirms, renames or dismisses it.
"""
from atlas_models import AtlasAlias, AtlasEntity, AtlasMention
from models import db
from services import atlas_store
from services.atlas import reconcile, roles, source
from services.atlas import text as T

CODE = "posible_misma_entidad"


def is_role_proposal(e):
    return e.origin == "generated_unconfirmed" and e.kind == "personaje" and "rol" in (e.attrs or {}) and not e.locked


def analyze_roles(user_id, book_id, run_id=None):
    book = source.read_book(user_id, book_id, with_text=True)
    writings = [{"writing_id": c["writing_id"], "chapter": c["index"] + 1, "text": c["text"]} for c in book["chapters"] if not c["poem"]]
    found = roles.find_roles(writings)
    rows = AtlasEntity.query.filter_by(book_id=book_id).all()
    names = {T.fold_key(e.name) for e in rows if not is_role_proposal(e)}
    names |= {a.folded for a in AtlasAlias.query.filter_by(book_id=book_id).all()}
    counts = dict(db.session.query(AtlasMention.entity_id, db.func.count()).filter(AtlasMention.book_id == book_id)
                  .group_by(AtlasMention.entity_id).all())
    silent = [{"id": e.id, "name": e.name, "kind": e.kind, "stage": e.stage, "notes": e.notes or ""} for e in rows
              if e.origin != "generated_unconfirmed" and not counts.get(e.id) and (e.kind in ("personaje", "sin_asignar") or e.stage == "semilla")
              and len(e.name) <= 60]
    # Parte 2.2: the author's relations of each silent card, and which cards share paragraphs with each role
    from atlas_models import AtlasRelation

    names_by_id = {e.id: e.name for e in rows}
    related = {}
    for r in AtlasRelation.query.filter(AtlasRelation.book_id == book_id, AtlasRelation.origin != "generated_unconfirmed").all():
        related.setdefault(r.source_id, set()).add(r.target_id)
        related.setdefault(r.target_id, set()).add(r.source_id)
    for card in silent:
        card["related"] = related.get(card["id"], set())
        card["relatedNames"] = {x: names_by_id.get(x, "?") for x in card["related"]}
    by_writing = {}
    for m in AtlasMention.query.filter_by(book_id=book_id).all():
        by_writing.setdefault(m.writing_id, []).append((m.start_pos, m.entity_id))
    texts = {w["writing_id"]: w["text"] for w in writings}
    open_props = {T.fold_key(e.name): e for e in rows if is_role_proposal(e)}
    proposals, created, kept = [], [], set()
    for key, r in found.items():
        if T.fold_key(r["display"]) in names:
            continue  # already a name or another name of a card
        together = {}
        for wid, start in r["unitKeys"]:
            text = texts.get(wid, "")
            end = text.find(chr(10), start)
            end = len(text) if end < 0 else end
            for pos, eid in by_writing.get(wid, ()):
                if start <= pos < end:
                    together[eid] = together.get(eid, 0) + 1
        cands = roles.candidates(r, silent, together=together)
        for c in cands:
            ev = [dict(q) for q in r["quotes"]]
            ev[0]["rol"] = r["display"]
            ev[0]["senales"] = c["breakdown"]  # the weighted breakdown, shown with the finding
            proposals.append({"code": CODE, "severity": "sugerencia", "method": "heuristica", "area": "fichas",
                              "message": f"{r['rule'][0].upper()}{r['rule'][1:]}, y «{c['name']}» aún no aparece escrito. ¿Son la misma "
                                         f"figura? Señales ({c['score']} puntos): {'; '.join(c['signals'])}.",
                              "entity_ids": [c["id"]], "evidence": ev, "fingerprint": reconcile.fingerprint(CODE, key, c["id"])})
        if cands:
            continue
        fk = T.fold_key(r["display"])
        if reconcile.name_dismissed(book_id, fk):
            continue
        attrs = {"rol": True, "apariciones": r["agent"], "regla": r["rule"],
                 "tipo": {"kind": "personaje", "confianza": "media", "method": "heuristica",
                          "motivo": f"Figura sin nombre: {r['rule']}.", "cita": r["quotes"][0]["quote"]},
                 "primera": r["quotes"][0]}
        row = open_props.pop(fk, None)
        if row is None:
            row = AtlasEntity(user_id=user_id, book_id=book_id, kind="personaje", name=r["display"][:200], stage="buzon", attrs=attrs,
                              origin="generated_unconfirmed", method="heuristica", locked=False, author_fields=[], sync_state="ok",
                              version=1, run_id=run_id)
            db.session.add(row)
            db.session.flush()
            created.append(row.id)
        else:
            atlas_store.apply_engine_update(row, {"attrs": attrs, "run_id": run_id})
        kept.add(row.id)
    for row in open_props.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
    reconcile.sync_findings(user_id, book_id, [CODE], proposals, run_id)
    db.session.flush()
    if created:  # a new figure is looked for at once (its mentions), like any card added
        from services import atlas_scan

        db.session.commit()
        for eid in created:
            atlas_scan.scan_entity(user_id, book_id, eid, book)
    return {"roles": len(found), "candidatos": len(proposals), "fichas_sin_nombre": len(kept)}
