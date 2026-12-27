import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent

# Two env files: backend/.env.local (laptop, default) and backend/.env.prod (servers).
# Pick with UNVEIL_ENV=prod. Falls back to the old backend/.env if the chosen file is missing.
# Variables already set in the process (Docker env, LiveKit agent secrets) always win.
UNVEIL_ENV = os.getenv("UNVEIL_ENV", "local")
for _name in (f".env.{UNVEIL_ENV}", ".env"):
    if (ROOT / _name).exists():
        load_dotenv(ROOT / _name)
        break


@dataclass
class Config:
    # Not required by the bridge (it only relays audio), so a bridge host never needs these keys.
    gnani_key: str = field(default_factory=lambda: os.getenv("GNANI_API_KEY", ""))
    gemini_key: str = field(default_factory=lambda: os.getenv("GEMINI_API_KEY", ""))
    # Name the LiveKit agent registers under, and the name the bridge dispatches. Use a different name
    # locally so a laptop agent never competes with the deployed one.
    agent_name: str = field(default_factory=lambda: os.getenv("LIVEKIT_AGENT_NAME") or "agri-booking")
    owner_name: str = field(default_factory=lambda: os.getenv("OWNER_NAME", "Sarthak"))
    voice: str = field(default_factory=lambda: os.getenv("TIMBRE_VOICE", "Shivani"))
    # LiveKit Inference first (steady latency, benchmarked 2026-11-06), Gemini API direct as last resort.
    # LiveKit Inference, in order. Hindi first-token medians (bench_lk.py, 2026-11-07): gpt-4o-mini 0.79 s,
    # gemma-4-31b-it 0.92 s, gemini-3-flash ~1.5 s. gpt-4o-mini is deprecated on Inference (retires 2027-01-14);
    # Gemma is its named replacement, so it is the fallback now and the primary once 4o-mini goes.
    lk_models: tuple = ("openai/gpt-4o-mini", "google/gemma-4-31b-it")
    gemini_models: tuple = ("gemini-3.1-flash-lite-preview",)
    stt_languages: str = field(default_factory=lambda: os.getenv("PRISMA_LANGUAGES", "hi-IN,en-IN,mr-IN"))  # expected caller languages
    # LiveKit agent: official Gnani plugin (livekit-agents[gnani]) with livekit-agent/gnani_v3.py on top, which
    # makes it send the STT model (Gnani defaults to Prisma v2.5 without it). hi-IN covers Hinglish.
    # Which speech-to-text hears the farmer: "soniox" or "deepgram" (LiveKit Inference, no extra key), or "gnani".
    stt_provider: str = field(default_factory=lambda: os.getenv("STT_PROVIDER", "soniox").strip().lower())
    soniox_model: str = field(default_factory=lambda: os.getenv("SONIOX_STT_MODEL", "soniox/stt-rt-v6"))
    deepgram_model: str = field(default_factory=lambda: os.getenv("DEEPGRAM_STT_MODEL", "deepgram/nova-3"))
    deepgram_language: str = field(default_factory=lambda: os.getenv("DEEPGRAM_STT_LANGUAGE", "hi"))
    stt_model: str = field(default_factory=lambda: os.getenv("GNANI_STT_MODEL", "prisma-v3.0"))
    stt_language: str = field(default_factory=lambda: os.getenv("GNANI_STT_LANGUAGE", "hi-IN"))
    tts_model: str = field(default_factory=lambda: os.getenv("GNANI_TTS_MODEL", "timbre-v3.0"))
    # Voices belong to one model: v3.0 has Shivani, Avinash, Lakshmi, ...; Nalini is v2.5 only.
    tts_voice: str = field(default_factory=lambda: os.getenv("GNANI_TTS_VOICE", "Shivani"))
    backup_tts: str = field(default_factory=lambda: os.getenv("BACKUP_TTS_MODEL", "cartesia/sonic-3.5"))
    sample_rate: int = 8000  # telephone audio end to end
    # Guard mode: Unveil rings the owner's own phone (the mobile set in the app) through LiveKit's outbound SIP
    # trunk (Exotel) and listens.
    sip_outbound_trunk: str = field(default_factory=lambda: os.getenv("LIVEKIT_SIP_OUTBOUND_TRUNK", ""))
    guard_ring_s: int = field(default_factory=lambda: int(os.getenv("GUARD_RING_S", "25")))  # then the AI answers
    # SIP calls: the agent opens a WebSocket to the app server and streams the call's events to it.
    server_url: str = field(default_factory=lambda: os.getenv("UNVEIL_SERVER_URL") or "http://localhost:8000")
    agent_link_secret: str = field(default_factory=lambda: os.getenv("AGENT_LINK_SECRET", ""))
    # Saved calls. On a server, point UNVEIL_DATA_DIR at a persistent disk so history survives restarts.
    calls_dir: Path = Path(os.getenv("UNVEIL_DATA_DIR", str(ROOT / "data"))) / "calls"
    cache_dir: Path = ROOT / "data" / "cache"
