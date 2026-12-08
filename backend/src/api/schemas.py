from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CourseCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    code: str = Field(min_length=1, max_length=30, pattern=r"^[A-Za-z0-9 _-]+$")
    name: str = Field(min_length=1, max_length=160)
    term: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=1500)
    color: Literal["green", "blue", "rose", "gold"] = "green"

    @field_validator("code")
    @classmethod
    def uppercase_code(cls, value: str) -> str:
        return value.upper()


class CourseUpdate(BaseModel):
    """The same rules as CourseCreate. Fields left out stay as they are.

    The types aren't optional, so an explicit null is refused just as it is on create. The None
    defaults aren't validated and only mark a field as left out.
    """

    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    code: str = Field(default=None, min_length=1, max_length=30, pattern=r"^[A-Za-z0-9 _-]+$")
    name: str = Field(default=None, min_length=1, max_length=160)
    term: str = Field(default=None, min_length=1, max_length=80)
    description: str = Field(default=None, max_length=1500)
    color: Literal["green", "blue", "rose", "gold"] = None  # type: ignore[assignment]

    @field_validator("code")
    @classmethod
    def uppercase_code(cls, value: str | None) -> str | None:
        return value.upper() if value is not None else None


class StudentRegister(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    student_id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=160)
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)


class StudentLogin(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    identifier: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=128)


class InstructorRegister(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(min_length=1, max_length=160)
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)


class InstructorLogin(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=128)
