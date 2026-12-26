"""Agent -> app server link for SIP calls.

The agent opens one WebSocket to the app server (bridge.py, /agent/ws) per call and streams the call's
events over it (transcript, state, report, latency, owner actions). The server sends owner actions back
over the same socket (owner_online, quick_reply, owner_join, hangup).

Never slows the call down: sending only queues the event, and a background task writes it. On every
(re)connect the first message is a full "hello" snapshot of the call, so a server restart or network
blip loses nothing. Transcript lines carry their index "i", so the server ignores ones it already has.
"""
import asyncio
import json
import logging

import aiohttp

log = logging.getLogger("unveil.link")


class ServerLink:
    def __init__(self, server_url: str, secret: str, snapshot, on_message):
        base = server_url.rstrip("/").replace("https://", "wss://", 1).replace("http://", "ws://", 1)
        self.url = base + "/agent/ws"
        self.secret = secret
        self.snapshot = snapshot      # () -> dict, sent as "hello" on every (re)connect
        self.on_message = on_message  # async (dict) -> None, for messages from the server
        self.ws: aiohttp.ClientWebSocketResponse | None = None
        self.connected = asyncio.Event()
        self.q: asyncio.Queue[dict] = asyncio.Queue(maxsize=1000)
        self.session: aiohttp.ClientSession | None = None
        self.tasks: list[asyncio.Task] = []
        self.closing = False

    def start(self):
        if not self.secret:
            log.warning("AGENT_LINK_SECRET is not set: the app will not see this call")
            return
        self.session = aiohttp.ClientSession()
        self.tasks = [asyncio.create_task(self._connect_loop()), asyncio.create_task(self._writer())]

    def send(self, kind: str, **data):
        """Queue an event; never blocks the call."""
        if not self.tasks:
            return
        if self.q.full():  # server unreachable for a long time: drop the oldest, the next hello has the state
            self.q.get_nowait()
            self.q.task_done()
        self.q.put_nowait({"type": kind, **data})

    async def _connect_loop(self):
        delay = 0.5
        while not self.closing:
            try:
                async with self.session.ws_connect(self.url, heartbeat=15,
                                                   headers={"Authorization": f"Bearer {self.secret}"}) as ws:
                    await ws.send_str(json.dumps({"type": "hello", **self.snapshot()}, ensure_ascii=False))
                    self.ws = ws
                    self.connected.set()
                    delay = 0.5
                    log.info("server link up")
                    async for m in ws:
                        if m.type == aiohttp.WSMsgType.TEXT:
                            try:
                                msg = json.loads(m.data)
                            except ValueError:
                                continue
                            asyncio.create_task(self.on_message(msg))
                        elif m.type in (aiohttp.WSMsgType.CLOSED, aiohttp.WSMsgType.ERROR):
                            break
            except asyncio.CancelledError:
                raise
            except Exception as e:
                log.warning("server link: %s", e)
            finally:
                self.connected.clear()
                self.ws = None
            if not self.closing:
                await asyncio.sleep(delay)
                delay = min(delay * 2, 5)

    async def _writer(self):
        while True:
            ev = await self.q.get()
            try:
                while True:
                    await self.connected.wait()
                    try:
                        await self.ws.send_str(json.dumps(ev, ensure_ascii=False))
                        break
                    except Exception:
                        await asyncio.sleep(0.2)  # socket just dropped; wait for the reconnect
            finally:
                self.q.task_done()

    async def close(self, reason: str | None = None, wait: float = 6.0):
        """Send "ended" after everything queued, waiting up to `wait` s (reconnecting if needed).
        Used as a LiveKit shutdown callback, which passes the shutdown reason as the first argument."""
        if not self.tasks:
            return
        self.send("ended")
        try:
            await asyncio.wait_for(self.q.join(), wait)
        except asyncio.TimeoutError:
            log.warning("server link: could not deliver the last events")
        self.closing = True
        for t in self.tasks:
            t.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        if self.ws is not None:
            await self.ws.close()
        await self.session.close()
