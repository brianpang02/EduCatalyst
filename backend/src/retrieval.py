from openai import OpenAI

from backend.src.embeddings import EMBEDDING_MODEL, embed_texts
from backend.src.store import Store


def retrieve_sources(
    store: Store, client: OpenAI, course_id: str, lecture_id: str, queries: list[str]
) -> dict[str, dict]:
    """Find up to three chunks per query in this lecture's linked materials, twenty in total."""
    queries = list(dict.fromkeys(query.strip() for query in queries if query.strip()))
    if not queries:
        return {}
    matches = []
    for vector in embed_texts(client, queries):
        matches.append(
            store.connection.execute(
                """SELECT ch.id, ch.text, ch.sources, r.id AS run_id, r.filename
                   FROM lecture_materials lm
                   JOIN documents d ON d.id = lm.document_id AND d.course = lm.course_id
                   JOIN runs r ON r.id = d.active_run_id AND r.document_id = d.id
                   JOIN chunks ch ON ch.run_id = r.id
                   WHERE lm.course_id = %s AND lm.lecture_id = %s
                     AND r.status = 'extracted' AND ch.embedding_model = %s
                   ORDER BY ch.embedding <=> %s::public.vector, ch.id
                   LIMIT 3""",
                (course_id, lecture_id, EMBEDDING_MODEL, str(vector)),
            ).fetchall()
        )
    rows = {}
    # Include the best match for each query before adding second and third matches.
    for rank in range(3):
        for group in matches:
            if rank < len(group) and len(rows) < 20:
                row = group[rank]
                rows[row["id"]] = row
    units_by_run = {
        run_id: {unit["id"]: unit for unit in store.get_extraction(run_id)["units"]}
        for run_id in {row["run_id"] for row in rows.values()}
    }
    return {
        row["id"]: {
            "id": row["id"],
            "text": row["text"],
            "filename": row["filename"],
            "run_id": row["run_id"],
            "references": [
                {**source, "locator": units_by_run[row["run_id"]][source["unit_id"]]["locator"]}
                for source in row["sources"]
            ],
        }
        for row in rows.values()
    }
