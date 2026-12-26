"""Farmer booking agent for Dharti Agri Rentals (adapted from Unveil's agent.py).

A farmer calls -> STT (Deepgram via LiveKit Inference, or Gnani: STT_PROVIDER) -> LLM -> Gnani TTS.
The server says whether the number is a known farmer.
save_booking sends a draft to the server; staff confirm it there.

Run from voice/:  python agent.py dev
"""
import asyncio
import logging
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from livekit import api as lk_api
from livekit import rtc
from livekit.agents import (Agent, AgentSession, JobContext, JobProcess, RunContext, STTContextOptions,
                            TurnHandlingOptions, WorkerOptions, cli, function_tool, inference, llm, room_io)
from livekit.plugins import gnani, noise_cancellation, silero

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gnani_v3  # noqa: E402
from keyterms import KEYTERMS, VILLAGE_LIST, english_village  # noqa: E402
from server_link import ServerLink  # noqa: E402
from unveil.config import Config  # noqa: E402

log = logging.getLogger("agri.agent")
IST = timezone(timedelta(hours=5, minutes=30))
SERVICES = ("rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool")

PROMPT = """You are the phone assistant of Dharti Agri Rentals, which rents farm machines near Indore.
Speak simple Hindi written in Devanagari script. Keep each reply to one or two short sentences. Ask one thing at a time.

Today is {today} (India).

Services and rates:
- rotavator (tractor and rotavator, with operator and diesel): 1000 rupees per hour
- seed_drill: 900 rupees per acre
- harvester (combine): 2000 rupees per acre
- straw_reaper: rate not fixed, the team will tell
- small_tool (battery sprayer or water pump): 300 rupees per day, 1000 rupees deposit

{caller}

Villages we serve, as "English name (Hindi name)": {villages}.
In save_booking, write the village with its English name from this list (for example Sanwer, not सांवेर).
If the village is not in the list, write what the farmer said in Latin script; the team will check it.

To take a booking you need: service, date, village, field size with its unit (acre or bigha), and crop.
Read the details back. When the farmer says they are correct, call save_booking.
Never promise a machine or a time. Say the team will confirm.
Never ask for an OTP, PIN, card number or password.
When the farmer is done, say goodbye and call end_call.
"""


class BookingAgent(Agent):
    def __init__(self, farmer: str | None, send, on_end):
        self.send = send
        self.on_end = on_end
        caller = (f"The caller is a registered farmer named {farmer}. Greet them by name. Do not ask their name."
                  if farmer else "The caller is new. Also ask their name.")
        super().__init__(instructions=PROMPT.format(today=datetime.now(IST).strftime("%A, %Y-%m-%d"), caller=caller,
                                                    villages=VILLAGE_LIST))
        self.farmer = farmer

    @function_tool
    async def save_booking(self, context: RunContext, service: str, preferred_date: str, village: str,
                           field_size: float = 0, field_unit: str = "acre", crop: str = "",
                           name: str = "", notes: str = ""):
        """Save the booking request. Call it only after the farmer confirmed the details.

        Args:
            service: One of rotavator, seed_drill, harvester, straw_reaper, small_tool.
            preferred_date: YYYY-MM-DD.
            village: The village's English name from the list in your instructions (e.g. Sanwer).
            field_size: Size of the field. 0 for a small tool.
            field_unit: "acre" or "bigha", exactly as the farmer said it.
            crop: soybean, wheat or other.
            name: Farmer's name in Latin script, for a new farmer.
            notes: Anything else the team should know.
        """
        if service not in SERVICES:
            return f"service must be one of {', '.join(SERVICES)}"
        try:
            date.fromisoformat(preferred_date)
        except ValueError:
            return "preferred_date must be YYYY-MM-DD"
        if not self.farmer and not name.strip():
            return "Ask the farmer's name first"
        self.send("booking", booking={
            "service": service, "preferred_date": preferred_date, "village": english_village(village)[:80],
            "field_size": field_size, "field_unit": field_unit, "crop": crop.strip()[:40],
            "name": (self.farmer or name).strip()[:80], "notes": notes.strip()[:200]})
        return "Saved. Tell the farmer the team will confirm by phone. Ask if they need anything else."

    @function_tool
    async def end_call(self, context: RunContext):
        """End the phone call. Use only after you have said goodbye."""
        await context.wait_for_playout()
        await self.on_end()


def build_stt(cfg: Config):
    """Speech-to-text chosen by STT_PROVIDER. Returns (stt, keyterms for the session)."""
    if cfg.stt_provider == "gnani":
        gnani_v3.install(cfg.stt_model)
        return gnani.STT(api_key=cfg.gnani_key, language=cfg.stt_language, sample_rate=cfg.sample_rate,
                         format="transcribe"), []
    if cfg.stt_provider == "deepgram":
        # LiveKit Inference: same LiveKit keys and billing, no Deepgram account. 8 kHz = phone audio as is.
        return inference.STT(model=cfg.deepgram_model, language=cfg.deepgram_language,
                             sample_rate=cfg.sample_rate), KEYTERMS
    raise SystemExit(f"STT_PROVIDER must be deepgram or gnani, not {cfg.stt_provider!r}")


def prewarm(proc: JobProcess):
    proc.userdata["vad"] = silero.VAD.load(min_silence_duration=0.35, activation_threshold=0.55)


async def entrypoint(ctx: JobContext):
    cfg = Config()
    await ctx.connect()
    caller = await ctx.wait_for_participant(kind=rtc.ParticipantKind.PARTICIPANT_KIND_SIP)
    number = caller.attributes.get("sip.phoneNumber") or "unknown"
    log.info("call from a farmer in room %s", ctx.room.name)

    transcript: list[dict] = []
    who: asyncio.Future = asyncio.get_running_loop().create_future()

    async def on_msg(msg: dict):
        if msg.get("type") == "farmer" and not who.done():
            who.set_result(msg.get("name"))

    def snapshot() -> dict:
        return {"room": ctx.room.name, "caller_number": number, "transcript": transcript}

    link = ServerLink(cfg.server_url, cfg.agent_link_secret, snapshot, on_msg)
    link.start()
    ctx.add_shutdown_callback(link.close)

    try:  # if the server is down, carry on as for a new farmer
        farmer = await asyncio.wait_for(who, 3)
    except asyncio.TimeoutError:
        farmer = None

    async def hang_up():
        try:
            await ctx.api.room.remove_participant(
                lk_api.RoomParticipantIdentity(room=ctx.room.name, identity=caller.identity))
        except Exception as e:
            log.warning("could not hang up: %s", e)
        ctx.shutdown("call ended")

    stt, keyterms = build_stt(cfg)
    log.info("speech-to-text: %s", cfg.stt_provider)
    session = AgentSession(
        stt=stt,
        stt_context_options=STTContextOptions(keyterms=keyterms) if keyterms else None,
        tts=gnani.TTS(api_key=cfg.gnani_key, model=cfg.tts_model, voice=cfg.tts_voice, language="auto",
                      sample_rate=cfg.sample_rate),
        llm=inference.LLM(cfg.lk_models[0], extra_kwargs={"max_completion_tokens": 200, "temperature": 0.3}),
        vad=ctx.proc.userdata["vad"],
        turn_handling=TurnHandlingOptions(  # settings tuned in Unveil for phone calls
            turn_detection=inference.TurnDetector(),
            endpointing={"mode": "dynamic", "min_delay": 0.3, "max_delay": 2.0},
            interruption={"min_duration": 0.5, "min_words": 0, "false_interruption_timeout": 1.5,
                          "resume_false_interruption": True, "discard_audio_if_uninterruptible": False},
            preemptive_generation={"preemptive_tts": False, "max_speech_duration": 8.0},
        ),
        aec_warmup_duration=2,
    )

    @session.on("conversation_item_added")
    def on_item(ev):
        item = ev.item
        if getattr(item, "type", "message") != "message" or item.role not in ("user", "assistant"):
            return
        if not item.text_content:
            return
        line = {"role": "caller" if item.role == "user" else "agent", "text": item.text_content,
                "ts": time.time(), "i": len(transcript)}
        transcript.append(line)
        link.send("transcript", **line)

    @ctx.room.on("participant_disconnected")
    def on_left(p: rtc.RemoteParticipant):
        if p.identity == caller.identity:
            ctx.shutdown("caller hung up")

    await session.start(
        agent=BookingAgent(farmer, link.send, hang_up), room=ctx.room,
        room_options=room_io.RoomOptions(
            participant_identity=caller.identity, close_on_disconnect=True,
            audio_input=room_io.AudioInputOptions(noise_cancellation=noise_cancellation.BVCTelephony())))

    hello = f"नमस्ते {farmer} जी" if farmer else "नमस्ते"
    session.say(f"{hello}, धरती एग्री रेंटल्स में आपका स्वागत है। मैं AI सहायक हूँ और यह कॉल रिकॉर्ड हो सकती है। "
                f"आपको कौन सी मशीन चाहिए?")


if __name__ == "__main__":
    cfg = Config()
    if any(a in sys.argv for a in ("start", "dev", "console")) and not (cfg.gnani_key and cfg.agent_link_secret):
        sys.exit("Set GNANI_API_KEY and AGENT_LINK_SECRET in voice/.env.local")
    logging.getLogger("agri").setLevel(logging.INFO)
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint, prewarm_fnc=prewarm, agent_name=cfg.agent_name))
