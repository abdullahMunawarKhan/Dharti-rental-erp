# The voice agent on LiveKit Cloud: `lk agent create` once, then `lk agent deploy`, from voice/.
# LiveKit Cloud sets LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET; the other keys are agent secrets.
FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1
RUN useradd --create-home --uid 10001 appuser
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY unveil unveil
COPY *.py ./
RUN mkdir -p data && python agent.py download-files && chown -R appuser /app
USER appuser
CMD ["python", "agent.py", "start"]
