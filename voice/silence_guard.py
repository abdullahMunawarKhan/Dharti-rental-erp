"""Never leave the farmer in silence.

Speech-to-text sometimes returns nothing for a short answer, and then the agent has nothing to reply to: to the
farmer it sounds frozen (27 Dec test calls). tick() is called twice a second and says what to do about it.
Plain logic without LiveKit, so it can be tested without a call.
"""

MISSED_AFTER = 2.5   # the farmer stopped speaking, but no words arrived
SILENT_AFTER = 7.0   # nobody is speaking
NOISE_AFTER = 10.0   # "speaking" without a single word: line noise
STUCK_AFTER = 10.0   # the agent is still thinking
MAX_TRIES = 4        # in a row without hearing a word, then say goodbye


class SilenceGuard:
    def __init__(self, now: float):
        self.agent, self.user = "initializing", "listening"
        self.agent_since = self.user_since = self.quiet_since = now
        self.unheard = False  # the farmer spoke and we have no words for it yet
        self.tries = 0

    def agent_state(self, state: str, now: float) -> None:
        self.agent, self.agent_since, self.quiet_since = state, now, now
        if state in ("thinking", "speaking"):
            self.unheard = False

    def user_state(self, state: str, now: float) -> None:
        if state == "away":  # LiveKit's own "no one there" signal; still silence for us
            state = "listening"
        if state == self.user:
            return
        self.user, self.user_since, self.quiet_since = state, now, now
        if state == "speaking":
            self.unheard = True

    def heard(self, now: float) -> None:
        """Any words from speech-to-text, partial or final."""
        self.unheard, self.tries, self.quiet_since = False, 0, now
        if self.user == "speaking":
            self.user_since = now

    def tick(self, now: float) -> str | None:
        """None, "missed", "silent", "stuck" or "goodbye"."""
        action = None
        if self.agent == "thinking":
            action = "stuck" if now - self.agent_since >= STUCK_AFTER else None
        elif self.agent == "listening":
            if self.user == "speaking":
                action = "missed" if self.unheard and now - self.user_since >= NOISE_AFTER else None
            elif self.unheard and now - self.user_since >= MISSED_AFTER:
                action = "missed"
            elif now - self.quiet_since >= SILENT_AFTER:
                action = "silent"
        if not action:
            return None
        self.unheard = False
        self.agent_since = self.user_since = self.quiet_since = now
        self.tries += 1
        return "goodbye" if self.tries > MAX_TRIES else action
