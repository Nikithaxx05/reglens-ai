import os
import re

from pwdlib import PasswordHash

from intelligence import CATEGORIES
from models import Category, Role, Session, User
from sqlalchemy import select


def seed():
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254 or not 12 <= len(password) <= 128:
        raise SystemExit("Set ADMIN_EMAIL and an ADMIN_PASSWORD of 12–128 characters.")
    with Session.begin() as connection:
        for name in ("administrator", "analyst", "reviewer"):
            if not connection.get(Role, name):
                connection.add(Role(name=name))
        for name in CATEGORIES:
            if not connection.get(Category, name):
                connection.add(Category(name=name))
        connection.flush()
        user = connection.scalar(select(User).where(User.email == email))
        if not user:
            connection.add(User(email=email, password_hash=PasswordHash.recommended().hash(password), role="administrator"))
        elif user.role != "administrator":
            raise SystemExit("ADMIN_EMAIL belongs to an account without the administrator role.")


if __name__ == "__main__":
    seed()
