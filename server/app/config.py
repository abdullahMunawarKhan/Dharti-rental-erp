from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/agri"
    agent_link_secret: str
    supabase_url: str  # e.g. https://<project-ref>.supabase.co
    supabase_jwt_secret: str | None = None  # only for projects still issuing legacy HS256 JWTs
    cors_origins: str = "http://localhost:5173,http://localhost:5174"
    travel_minutes: int = 30  # flat travel time between villages


settings = Settings()
