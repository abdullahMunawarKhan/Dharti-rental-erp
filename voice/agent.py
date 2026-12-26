"""Farmer booking agent for Dharti Agri Rentals (adapted from Unveil's agent.py).

A farmer calls -> STT (Soniox or Deepgram via LiveKit Inference, or Gnani: STT_PROVIDER) -> LLM -> Gnani TTS.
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
                            TurnHandlingOptions, WorkerOptions, cli, function_tool, inference, llm, room_io,
                            tts)
from livekit.plugins import gnani, noise_cancellation, silero

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gnani_v3  # noqa: E402
from keyterms import KEYTERMS, VILLAGE_LIST, english_term, english_village  # noqa: E402
from server_link import ServerLink  # noqa: E402
from silence_guard import SilenceGuard  # noqa: E402
from unveil.config import Config  # noqa: E402

log = logging.getLogger("agri.agent")
# Calls run in a separate process, so set up the log there too: voice/data/agent.log (git-ignored).
_LOG_FILE = Path(__file__).resolve().parent / "data" / "agent.log"
_LOG_FILE.parent.mkdir(exist_ok=True)
if not logging.getLogger("agri").handlers:
    _h = logging.FileHandler(_LOG_FILE, encoding="utf-8")
    _h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logging.getLogger("agri").addHandler(_h)
    logging.getLogger("agri").setLevel(logging.INFO)
    # LiveKit's own warnings and errors from inside the call (TTS/LLM failures), in the same file
    _w = logging.FileHandler(_LOG_FILE, encoding="utf-8")
    _w.setLevel(logging.WARNING)
    _w.setFormatter(logging.Formatter("%(asctime)s %(levelname)s [livekit] %(message)s"))
    logging.getLogger("livekit").addHandler(_w)
IST = timezone(timedelta(hours=5, minutes=30))
# Per-turn timings worth logging (seconds): why a reply is slow.
MISSED = "माफ़ कीजिए, आवाज़ साफ़ नहीं आई। फिर से बोलिए।"
GOODBYE = "आवाज़ नहीं आ रही है। हमारी टीम आपको वापस कॉल करेगी। धन्यवाद।"
TIMING_FIELDS = ("end_of_utterance_delay", "transcription_delay", "on_user_turn_completed_delay",
                 "ttft", "ttfb", "duration", "audio_duration")
SERVICES = ("rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool")

PROMPT = """You are the phone assistant of Dharti Agri Rentals, which rents farm machines near Indore.
Speak simple Hindi written in Devanagari script. Keep each reply to ONE short sentence (under 12 words).
Ask one thing at a time. Do not repeat back what the farmer just said, except when reading back the final booking.
If the farmer names a place that is not in the village list (for example Indore), accept it as the village at once
and ask the next question; the team will check it. Do not ask for the village again.
Never ask the same question more than twice.

Today is {today} (India).
Never calculate a date yourself. Look it up here (what the farmer says = the date to save):
{dates}

Services and rates:
- rotavator (tractor and rotavator, with operator and diesel): 1000 rupees per hour
- seed_drill: 900 rupees per acre
- harvester (combine): 2000 rupees per acre
- straw_reaper: rate not fixed, the team will tell
- small_tool (battery sprayer or water pump): 300 rupees per day, 1000 rupees deposit

{caller}

The words come from speech recognition over the phone and can be slightly wrong. If a word sounds like one of our
villages, machines or crops, take it as that one (for example सामवेर means Sanwer).
Villages we serve, as "English name (Hindi name)": {villages}.
In save_booking, write the village with its English name from this list (for example Sanwer, not सांवेर).
If the village is not in the list, write what the farmer said in Latin script; the team will check it.

To take a booking you need: service, date, village, field size with its unit (acre or bigha), and crop.
Remember details the farmer gives early, and never ask for something they already told you.
When you have everything, read the details back in ONE spoken sentence, then ask if it is right. For example:
"कल अट्ठाईस दिसंबर को सांवेर में तीन बीघा गेहूँ के लिए रोटावेटर, सही है?"
Everything you write is spoken aloud: no lists, no line breaks, no symbols, and dates in Hindi words, never 2026-12-28.
When the farmer says it is right, call save_booking at once.
It is only a request until the team confirms, so never say the booking is done or confirmed.
Never promise a machine or a time. Say the team will confirm.
Never ask for an OTP, PIN, card number or password.
When the farmer is done, say goodbye and call end_call.
"""


WEEKDAYS = ("सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार", "रविवार")
MONTHS = ("जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर")


def date_table(today: date) -> str:
    """The next 31 days as a lookup: LLMs get "kal" and "ek tarikh" wrong when they work dates out themselves."""
    rows = []
    for n in range(31):
        d = today + timedelta(days=n)
        words = [("आज", "कल", "परसों")[n]] if n < 3 else []
        words.append(f"{d.day} तारीख, {d.day} {MONTHS[d.month - 1]}")
        if n < 7:
            words.append(WEEKDAYS[d.weekday()])
        rows.append(f"{', '.join(words)} = {d.isoformat()}")
    return "\n".join(rows)


class BookingAgent(Agent):
    def __init__(self, farmer: str | None, send, on_end):
        self.send = send
        self.on_end = on_end
        caller = (f"The caller is a registered farmer named {farmer}. Greet them by name. Do not ask their name."
                  if farmer else "The caller is new. Also ask their name.")
        super().__init__(instructions=PROMPT.format(today=datetime.now(IST).strftime("%A, %Y-%m-%d"), caller=caller,
                                                    dates=date_table(datetime.now(IST).date()),
                                                    villages=VILLAGE_LIST))
        self.farmer = farmer

    @function_tool
    async def save_booking(self, context: RunContext, service: str, preferred_date: str, village: str,
                           field_size: float = 0, field_unit: str = "acre", crop: str = "",
                           name: str = "", notes: str = ""):
        """Save the booking request. Call it only after the farmer confirmed the details.

        Args:
            service: One of rotavator, seed_drill, harvester, straw_reaper, small_tool.
            preferred_date: YYYY-MM-DD, copied from the date table in your instructions.
            village: The village's English name from the list in your instructions (e.g. Sanwer).
            field_size: Size of the field. 0 for a small tool.
            field_unit: "acre" or "bigha", exactly as the farmer said it.
            crop: soybean, wheat or other.
            name: Farmer's name in Latin script, for a new farmer.
            notes: Anything else the team should know.
        """
        log.info("save_booking called: service=%s date=%s village=%s size=%s %s crop=%s name=%s",
                 service, preferred_date, village, field_size, field_unit, crop, name)
        if service not in SERVICES:
            return f"service must be one of {', '.join(SERVICES)}"
        try:
            day = date.fromisoformat(preferred_date)
        except ValueError:
            return "preferred_date must be YYYY-MM-DD"
        today = datetime.now(IST).date()
        if day < today:
            return (f"{preferred_date} is in the past; today is {today}. Work out the next such date that is still to "
                    "come, tell the farmer that date, and call save_booking again after they agree.")
        if not self.farmer and not name.strip():
            return "Ask the farmer's name first"
        self.send("booking", booking={
            "service": service, "preferred_date": preferred_date, "village": english_village(village)[:80],
            "field_size": field_size, "field_unit": english_term(field_unit), "crop": english_term(crop)[:40],
            "name": (self.farmer or name).strip()[:80], "notes": notes.strip()[:200]})
        return ("Request saved, not confirmed. Say in one short sentence that the request is noted and the team will "
                "phone to confirm. Ask if they need anything else.")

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
    if cfg.stt_provider == "soniox":
        # LiveKit Inference, same keys. Default since 27 Dec: on short phone answers Deepgram returned nothing for
        # village names (Sanwer, Betma). With our words as context Soniox got 12 of 12 test answers right, and the
        # endpoint settings cut its delay from 0.7 s to 0.2 s.
        return inference.STT(model=cfg.soniox_model, language="hi", sample_rate=cfg.sample_rate, extra_kwargs={
            "context": {"terms": KEYTERMS}, "endpoint_sensitivity": 0.5,
            "endpoint_latency_adjustment_level": 2, "max_endpoint_delay_ms": 1000}), []
    if cfg.stt_provider == "deepgram":
        # LiveKit Inference: same LiveKit keys and billing, no Deepgram account. 8 kHz = phone audio as is.
        return inference.STT(model=cfg.deepgram_model, language=cfg.deepgram_language,
                             sample_rate=cfg.sample_rate), KEYTERMS
    raise SystemExit(f"STT_PROVIDER must be soniox, deepgram or gnani, not {cfg.stt_provider!r}")


def prewarm(proc: JobProcess):
    # 0.5 is LiveKit's default. 0.35 counted line noise as speech, so the turn never ended (27 Dec test call).
    proc.userdata["vad"] = silero.VAD.load(min_silence_duration=0.35, activation_threshold=0.5)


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
        farmer = await asyncio.wait_for(who, 6)  # the database is far away; the server answers this first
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
        # Gnani allows one request at a time on our account, so a second caller would hear nothing: switch to a
        # LiveKit voice at once when Gnani refuses or fails.
        tts=tts.FallbackAdapter([
            gnani.TTS(api_key=cfg.gnani_key, model=cfg.tts_model, voice=cfg.tts_voice, language="auto",
                      sample_rate=cfg.sample_rate),
            inference.TTS(cfg.backup_tts, language="hi", sample_rate=cfg.sample_rate)], max_retry_per_tts=0),
        llm=llm.FallbackAdapter(  # if the first model is slow or down, the next one answers
            [inference.LLM(m, extra_kwargs={"max_completion_tokens": 200, "temperature": 0.3})
             for m in cfg.lk_models], attempt_timeout=4.0),
        vad=ctx.proc.userdata["vad"],
        turn_handling=TurnHandlingOptions(  # settings tuned in Unveil for phone calls
            turn_detection=inference.TurnDetector(),
            # max 1.2 s: in Hindi the turn detector is often unsure and used to wait the full 2.0 s every turn.
            # min 0.5 s: LiveKit warned that 0.3 s commits the turn before the phone transcript arrives.
            endpointing={"mode": "dynamic", "min_delay": 0.5, "max_delay": 1.2},
            interruption={"min_duration": 0.5, "min_words": 0, "false_interruption_timeout": 1.5,
                          "resume_false_interruption": True, "discard_audio_if_uninterruptible": False},
            preemptive_generation={"preemptive_tts": False, "max_speech_duration": 8.0},
        ),
        aec_warmup_duration=2,
    )

    question = ""  # what the agent last asked, to ask it again

    @session.on("metrics_collected")
    def on_metrics(ev):
        m = ev.metrics
        data = {k: round(v, 2) for k, v in m.model_dump().items() if k in TIMING_FIELDS and isinstance(v, float)}
        if data:
            log.info("timing %s %s", type(m).__name__, data)

    @session.on("conversation_item_added")
    def on_item(ev):
        item = ev.item
        if getattr(item, "type", "message") != "message" or item.role not in ("user", "assistant"):
            return
        if not item.text_content:
            return
        line = {"role": "caller" if item.role == "user" else "agent", "text": item.text_content,
                "ts": time.time(), "i": len(transcript)}
        log.info("%s: %s", line["role"], line["text"])
        nonlocal question
        if item.role == "assistant" and "सुन पा रहे" not in line["text"] and line["text"] != MISSED:
            question = line["text"].split("।")[-1].strip() or line["text"]
        transcript.append(line)
        link.send("transcript", **line)

    guard = SilenceGuard(time.monotonic())

    @session.on("agent_state_changed")
    def on_agent_state(ev):
        guard.agent_state(ev.new_state, time.monotonic())

    @session.on("user_state_changed")
    def on_user_state(ev):
        guard.user_state(ev.new_state, time.monotonic())

    @session.on("user_input_transcribed")
    def on_words(ev):
        if ev.transcript.strip():
            guard.heard(time.monotonic())

    async def watch_silence():
        while True:
            await asyncio.sleep(0.5)
            action = guard.tick(time.monotonic())
            if not action:
                continue
            log.info("silence guard: %s (try %s)", action, guard.tries)
            if action == "goodbye":
                await session.say(GOODBYE, allow_interruptions=False)
                await hang_up()
                return
            if action == "stuck":
                session.interrupt()
            text = f"हेलो, आप सुन पा रहे हैं? {question}" if action == "silent" else MISSED
            session.say(text.strip(), allow_interruptions=False)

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
    log.info("greeting %s", "known farmer: " + farmer if farmer else "new caller")
    # Short on purpose: the Gnani voice speaks slowly, and the old greeting took 9 s
    session.say(f"{hello}, धरती एग्री रेंटल्स। कॉल रिकॉर्ड होगी। कौन सी मशीन चाहिए?")

    watcher = asyncio.create_task(watch_silence())

    async def stop_watching(_reason: str = ""):
        watcher.cancel()

    ctx.add_shutdown_callback(stop_watching)


if __name__ == "__main__":
    cfg = Config()
    if any(a in sys.argv for a in ("start", "dev", "console")) and not (cfg.gnani_key and cfg.agent_link_secret):
        sys.exit("Set GNANI_API_KEY and AGENT_LINK_SECRET in voice/.env.local")
    logging.getLogger("agri").setLevel(logging.INFO)
    # Note: num_idle_processes=1 (a pre-warmed call process) froze the call right after the greeting on
    # Windows (27 Dec test), so the dev default (0) stays: the first call waits ~2 s for a process instead.
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint, prewarm_fnc=prewarm, agent_name=cfg.agent_name))
