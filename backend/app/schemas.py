from pydantic import BaseModel


class Health(BaseModel):
    status: str
    fastf1_version: str
    auth_configured: bool
