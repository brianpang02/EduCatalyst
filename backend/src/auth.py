import base64
import hashlib
import hmac
import os
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request, Response

from backend.src.store import Store


@dataclass(frozen=True)
class Role:
    cookie: str
    users: str
    sessions: str
    user_column: str
    columns: str
    login_message: str


STUDENT = Role(
    cookie="educatalyst_student_session",
    users="students",
    sessions="student_sessions",
    user_column="student_id",
    columns="u.id, u.student_id, u.name, u.email",
    login_message="Student login required.",
)
INSTRUCTOR = Role(
    cookie="educatalyst_instructor_session",
    users="instructors",
    sessions="instructor_sessions",
    user_column="instructor_id",
    columns="u.id, u.name, u.email",
    login_message="Instructor login required.",
)

SESSION_TTL = timedelta(days=7)
_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1


def normalize_email(value: str) -> str:
    return value.strip().lower()


def normalize_student_id(value: str) -> str:
    return value.strip().upper()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode(), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=64
    )
    def encode(value):
        return base64.urlsafe_b64encode(value).decode().rstrip("=")

    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${encode(salt)}${encode(digest)}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, n, r, p, salt_text, digest_text = encoded.split("$")
        if algorithm != "scrypt":
            return False
        def decode(value):
            return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))

        actual = hashlib.scrypt(
            password.encode(),
            salt=decode(salt_text),
            n=int(n),
            r=int(r),
            p=int(p),
            dklen=len(decode(digest_text)),
        )
        return hmac.compare_digest(actual, decode(digest_text))
    except (ValueError, TypeError):
        return False


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(store: Store, role: Role, user_id: str, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + SESSION_TTL
    store.connection.execute(
        f"""INSERT INTO {role.sessions} (id, {role.user_column}, token_hash, expires_at)
            VALUES (%s, %s, %s, %s)""",
        (secrets.token_hex(16), user_id, _token_hash(token), expires_at),
    )
    response.set_cookie(
        role.cookie,
        token,
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=os.environ.get("ENVIRONMENT", "").lower() == "production",
        path="/",
    )


def clear_session(store: Store, role: Role, request: Request, response: Response) -> None:
    token = request.cookies.get(role.cookie)
    if token:
        store.connection.execute(
            f"DELETE FROM {role.sessions} WHERE token_hash = %s", (_token_hash(token),)
        )
    response.delete_cookie(role.cookie, path="/")


def current_user(store: Store, role: Role, request: Request) -> dict:
    token = request.cookies.get(role.cookie)
    if not token:
        raise HTTPException(401, role.login_message)
    row = store.connection.execute(
        f"""SELECT {role.columns}
            FROM {role.sessions} s
            JOIN {role.users} u ON u.id = s.{role.user_column}
            WHERE s.token_hash = %s AND s.expires_at > CURRENT_TIMESTAMP""",
        (_token_hash(token),),
    ).fetchone()
    if not row:
        raise HTTPException(401, role.login_message)
    return row


def current_student(store: Store, request: Request) -> dict:
    return current_user(store, STUDENT, request)


def current_instructor(store: Store, request: Request) -> dict:
    return current_user(store, INSTRUCTOR, request)
