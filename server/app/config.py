from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from server/.env (never committed). See .env.example."""
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str  # Supabase session pooler, postgresql+psycopg://...
    supabase_url: str  # https://<project>.supabase.co
    supabase_secret_key: str  # sb_secret_...: server only (creates accounts, uploads photos)
    agent_link_secret: str  # shared with the voice agent
    login_domain: str = "dharti.app"  # phone 9000000001 logs in as 9000000001@dharti.app


settings = Settings()
