import logging
import math
import re
from dataclasses import dataclass

from openai import OpenAI, OpenAIError

from backend.src.models import SourceUnit

EMBEDDING_MODEL = "text-embedding-3-small"
EMBEDDING_DIMENSIONS = 1536
MAX_CHUNK_BYTES = 6000
SIMILARITY_THRESHOLD = 0.75
BATCH_SIZE = 32
CHUNKING_CONFIG = {
    "model": EMBEDDING_MODEL,
    "dimensions": EMBEDDING_DIMENSIONS,
    "max_chunk_bytes": MAX_CHUNK_BYTES,
    "similarity_threshold": SIMILARITY_THRESHOLD,
}

logger = logging.getLogger(__name__)


@dataclass
class Chunk:
    text: str
    sources: list[dict]
    embedding: list[float]


def _passages(unit: SourceUnit):
    text = unit.text
    boundaries = [0]
    if unit.kind not in {"page", "image"} or len(text.encode("utf-8")) > MAX_CHUNK_BYTES:
        boundaries.extend(match.end() for match in re.finditer(r"\n\s*\n|(?<=[.!?。！？])\s+", text))
    boundaries.append(len(text))
    for start, end in zip(boundaries, boundaries[1:], strict=False):
        while start < end:
            while start < end and text[start].isspace():
                start += 1
            if start == end:
                break
            part = text[start:end].encode("utf-8")[:MAX_CHUNK_BYTES].decode("utf-8", "ignore")
            stop = start + len(part)
            if stop < end:
                breaks = list(re.finditer(r"\s+", part))
                if breaks:
                    stop = start + breaks[-1].start()
            trimmed = text[start:stop].rstrip()
            if trimmed:
                yield trimmed, {
                    "unit_id": unit.id,
                    "start_char": start,
                    "end_char": start + len(trimmed),
                }
            start = stop


def embed_texts(client: OpenAI, texts: list[str]) -> list[list[float]]:
    vectors = []
    for start in range(0, len(texts), BATCH_SIZE):
        batch = texts[start : start + BATCH_SIZE]
        response = client.embeddings.create(
            model=EMBEDDING_MODEL,
            dimensions=EMBEDDING_DIMENSIONS,
            input=batch,
            encoding_format="float",
        )
        data = sorted(response.data, key=lambda item: item.index)
        if [item.index for item in data] != list(range(len(batch))):
            raise ValueError("OpenAI returned incomplete embeddings.")
        for item in data:
            vector = item.embedding
            if (
                len(vector) != EMBEDDING_DIMENSIONS
                or not all(math.isfinite(value) for value in vector)
                or not any(vector)
            ):
                raise ValueError("OpenAI returned an invalid embedding.")
            vectors.append(vector)
    return vectors


def _cosine(left: list[float], right: list[float]) -> float:
    dot = sum(a * b for a, b in zip(left, right, strict=True))
    norm = math.sqrt(sum(a * a for a in left) * sum(b * b for b in right))
    return dot / norm if norm else 0.0


def build_chunks(units: list[SourceUnit]) -> list[Chunk]:
    passages = [passage for unit in units for passage in _passages(unit)]
    if not passages:
        return []
    try:
        with OpenAI(timeout=60, max_retries=0) as client:
            vectors = embed_texts(client, [text for text, _ in passages])
            chunks: list[Chunk] = []
            group_vector: list[float] = []
            for (text, source), vector in zip(passages, vectors, strict=True):
                if (
                    chunks
                    and len((chunks[-1].text + "\n\n" + text).encode("utf-8")) <= MAX_CHUNK_BYTES
                    and _cosine(group_vector, vector) >= SIMILARITY_THRESHOLD
                ):
                    chunks[-1].text += "\n\n" + text
                    chunks[-1].sources.append(source)
                    group_vector = [a + b for a, b in zip(group_vector, vector, strict=True)]
                else:
                    chunks.append(Chunk(text, [source], vector))
                    group_vector = vector
            merged = [chunk for chunk in chunks if len(chunk.sources) > 1]
            for chunk, vector in zip(merged, embed_texts(client, [chunk.text for chunk in merged]), strict=True):
                chunk.embedding = vector
            return chunks
    except OpenAIError as exc:
        logger.warning(
            "OpenAI embedding failed (%s). Check API access, connection and quota.",
            type(exc).__name__,
        )
        raise RuntimeError(
            "This file's text couldn't be indexed right now. Upload it again later."
        ) from None
