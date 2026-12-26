"""Make the official Gnani plugin (livekit-plugins-gnani 1.8.11) use Prisma v3.0 and Timbre v3.0.

The plugin has two gaps, both checked against docs.gnani.ai on 2026-11-07:

- STT: it never sends the `model` header, and Gnani's /stt/v3/stream then uses its default, Prisma v2.5.
  `model: prisma-v3.0` must be sent explicitly. The plugin builds its headers inside the stream, so this
  wraps `websockets.connect` and adds the header only for that one Gnani URL; other connections pass through.
- TTS: the plugin sends `language` only for timbre-v2.5. Timbre v3.0 supports it too (the docs mark it
  required), so it is added back for v3 models.

Call `install(stt_model)` once before any Gnani stream opens.
"""
import websockets
from livekit.plugins.gnani import tts as _gnani_tts

STT_STREAM_PATH = "/stt/v3/stream"
_installed = False


def install(stt_model: str) -> None:
    global _installed
    if _installed:
        return
    _installed = True

    connect = websockets.connect

    def connect_with_model(uri, *args, **kwargs):
        if isinstance(uri, str) and uri.endswith(STT_STREAM_PATH) and "api.vachana.ai" in uri:
            kwargs["additional_headers"] = {**(kwargs.get("additional_headers") or {}), "model": stt_model}
        return connect(uri, *args, **kwargs)

    websockets.connect = connect_with_model

    build = _gnani_tts._build_payload

    def build_payload(opts, text):
        payload = build(opts, text)
        if opts.model.startswith("timbre-v3") and opts.language is not None:
            payload["language"] = opts.language
        return payload

    _gnani_tts._build_payload = build_payload
