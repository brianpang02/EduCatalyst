import logging
from contextlib import closing
from io import BytesIO
from pathlib import Path

import pypdfium2 as pdfium
from markdown_it import MarkdownIt
from openai import OpenAI, OpenAIError
from PIL import Image, ImageOps
from pypdf import PdfReader

from backend.src.models import Extraction, Options, SourceUnit
from backend.src.vision import extract_content, vision_model

MAX_RENDER_PIXELS = 20_000_000
MAX_TEXT_CHARS = 12_000

logger = logging.getLogger(__name__)


def _pdf(content: bytes, options: Options, client: OpenAI, model: str) -> Extraction:
    reader = PdfReader(BytesIO(content))
    if reader.is_encrypted:
        raise ValueError("Encrypted PDFs are unsupported. Supply an unencrypted copy.")
    if not reader.pages:
        raise ValueError("The PDF has no pages.")
    if len(reader.pages) > options.max_pages:
        raise ValueError(f"PDF exceeds the {options.max_pages}-page limit.")
    labels = reader.page_labels
    units = []
    with pdfium.PdfDocument(content) as rendered:
        for index in range(len(reader.pages)):
            with closing(rendered[index]) as page:
                scale = options.dpi / 72
                pixels = page.get_width() * page.get_height() * scale**2
                if pixels > MAX_RENDER_PIXELS:
                    scale *= (MAX_RENDER_PIXELS / pixels) ** 0.5
                with closing(page.render(scale=scale)) as bitmap, bitmap.to_pil() as image:
                    text = extract_content(image, client, model)
            units.append(
                SourceUnit(
                    id=f"page-{index + 1:04d}",
                    kind="page",
                    text=text,
                    locator={"page": index + 1, "page_label": labels[index]},
                    method="llm",
                    llm_model=model,
                )
            )
    return Extraction(units)


def _image(content: bytes, client: OpenAI, model: str) -> Extraction:
    with (
        Image.open(BytesIO(content)) as original,
        ImageOps.exif_transpose(original) as oriented,
        oriented.convert("RGBA") as rgba,
        Image.new("RGB", rgba.size, "white") as image,
    ):
        image.paste(rgba, mask=rgba.getchannel("A"))
        return Extraction(
            [
                SourceUnit(
                    id="image-0001",
                    kind="image",
                    text=extract_content(image, client, model),
                    locator={"image": 1, "width": image.width, "height": image.height},
                    method="llm",
                    llm_model=model,
                )
            ]
        )


def _text(content: bytes, markdown: bool, client: OpenAI, model: str) -> Extraction:
    text = content.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    if "\x00" in text:
        raise ValueError("Text contains null bytes. Supply UTF-8 text, not a binary file.")
    if not text.strip():
        return Extraction([], ["The document is empty or contains only whitespace."])
    lines = text.splitlines(keepends=True)
    headings = []
    if markdown:
        tokens = MarkdownIt("commonmark").parse(text)
        for index, token in enumerate(tokens):
            if token.type == "heading_open" and token.level == 0 and token.map:
                headings.append((token.map[0], int(token.tag[1:]), tokens[index + 1].content))
    units = []
    stack: list[tuple[int, str]] = []
    boundaries = sorted({0, len(lines), *(line for line, _, _ in headings)})
    heading_at = {line: (level, title) for line, level, title in headings}
    for start, end in zip(boundaries, boundaries[1:], strict=False):
        if start in heading_at:
            level, title = heading_at[start]
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, title))
        section = "".join(lines[start:end])
        line_start = start + 1
        for offset in range(0, len(section), MAX_TEXT_CHARS):
            part = section[offset : offset + MAX_TEXT_CHARS]
            if part.strip():
                units.append(
                    SourceUnit(
                        id=f"section-{len(units) + 1:04d}",
                        kind="section" if markdown else "text",
                        text=extract_content(part, client, model),
                        locator={
                            "line_start": line_start,
                            "line_end": line_start + part.rstrip("\n").count("\n"),
                        },
                        method="llm",
                        llm_model=model,
                        title=stack[-1][1] if stack else None,
                        heading_path=[title for _, title in stack],
                    )
                )
            line_start += part.count("\n")
    return Extraction(units)


def extract(content: bytes, filename: str, options: Options) -> Extraction:
    model = vision_model()
    if not model:
        logger.warning("Reading files needs OPENAI_API_KEY in the backend environment.")
        raise ValueError("This file couldn't be read right now. Upload it again later.")
    suffix = Path(filename).suffix.lower()
    try:
        with OpenAI(timeout=60, max_retries=0) as client:
            if suffix == ".pdf":
                return _pdf(content, options, client, model)
            if suffix in {".png", ".jpg", ".jpeg"}:
                return _image(content, client, model)
            if suffix in {".txt", ".md", ".markdown"}:
                return _text(content, suffix != ".txt", client, model)
    except OpenAIError as exc:
        raise RuntimeError(
            f"OpenAI extraction failed ({type(exc).__name__}). "
            "Check the API key, model access, connection, and quota, then retry."
        ) from None
    raise ValueError(f"Unsupported format: {suffix}")
