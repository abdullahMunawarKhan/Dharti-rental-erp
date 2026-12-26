from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/agri"
    jwt_secret: str
    agent_link_secret: str
    travel_minutes: int = 30  # flat travel time between villages


settings = Settings()
