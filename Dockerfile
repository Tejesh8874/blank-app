FROM python:3.12-alpine
WORKDIR /app
COPY server.py .
COPY web web
EXPOSE 3000
CMD ["python", "server.py"]

