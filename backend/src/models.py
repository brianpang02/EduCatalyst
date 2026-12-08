from dataclasses import asdict, dataclass, field

PIPELINE_VERSION = "4"
SUPPORTED_SUFFIXES = {".pdf", ".txt", ".md", ".markdown", ".png", ".jpg", ".jpeg"}


@dataclass(frozen=True)
class Metadata:
    course: str
    key: str
    title: str
    kind: str = "other"
    week: int | None = None

    def __post_init__(self):
        if not all(value.strip() for value in (self.course, self.key, self.title, self.kind)):
            raise ValueError("Course, key, title, and kind must not be empty.")
        if self.week is not None and self.week < 1:
            raise ValueError("Week must be a positive integer.")


@dataclass(frozen=True)
class Options:
    dpi: int = 150
    max_pages: int = 500

    def __post_init__(self):
        if not 72 <= self.dpi <= 300:
            raise ValueError("DPI must be between 72 and 300.")
        if self.max_pages < 1:
            raise ValueError("Maximum pages must be positive.")


@dataclass
class SourceUnit:
    id: str
    kind: str
    text: str
    locator: dict
    method: str
    title: str | None = None
    heading_path: list[str] = field(default_factory=list)
    llm_model: str | None = None
    warnings: list[str] = field(default_factory=list)
    needs_review: bool = False


@dataclass
class Extraction:
    units: list[SourceUnit]
    warnings: list[str] = field(default_factory=list)

    @property
    def status(self) -> str:
        if not self.units or any(unit.needs_review for unit in self.units):
            return "needs_review"
        return "extracted"

    def to_dict(self) -> dict:
        return asdict(self)
