from openai import OpenAI

from backend.src.embeddings import EMBEDDING_MODEL, embed_texts
from backend.src.store import Store


def retrieve_sources(
    store: Store, client: OpenAI, course_id: str, week: int, queries: list[str]
) -> dict[str, dict]:
    """Find up to three lecture chunks per query, capped at twenty distinct chunks."""
    queries = list(dict.fromkeys(query.strip() for query in queries if query.strip()))
    if not queries:
        return {}
    matches = []
    for vector in embed_texts(client, queries):
        matches.append(
            store.connection.execute(
                """SELECT ch.id, ch.text, ch.sources, r.id AS run_id, r.filename
               FROM chunks ch JOIN runs r ON r.id = ch.run_id
               JOIN documents d ON d.id = r.document_id AND d.active_run_id = r.id
               WHERE d.course = %s AND r.status = 'extracted'
                 AND r.metadata->>'week' = %s AND r.metadata->>'kind' = 'lecture'
                 AND ch.embedding_model = %s
               ORDER BY ch.embedding <=> %s::public.vector, ch.id
               LIMIT 3""",
                (course_id, str(week), EMBEDDING_MODEL, str(vector)),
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
