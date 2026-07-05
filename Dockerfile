FROM python:3.11-slim

# Install Node.js 20.x LTS
RUN apt-get update && \
    apt-get install -y curl && \
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && \
    apt-get install -y nodejs && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python deps — cached layer (only rebuilds if requirements.txt changes)
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Node deps — cached layer (only rebuilds if package-lock.json changes)
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci

# Build React frontend
COPY frontend/ ./frontend/
RUN cd frontend && npm run build

# Copy backend source
COPY backend/ ./backend/
COPY infrastructure/ ./infrastructure/

EXPOSE 7860

CMD ["uvicorn", "backend.hf_app:app", "--host", "0.0.0.0", "--port", "7860"]
