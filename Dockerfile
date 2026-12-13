FROM python:3.12-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m wildfire && mkdir -p data/raw && chown -R wildfire data
COPY . .
USER wildfire
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
