from typing import Annotated

from fastapi import Depends

from backend.src.store import Store


def get_store():
    store = Store()
    try:
        yield store
    finally:
        store.close()


Database = Annotated[Store, Depends(get_store)]
