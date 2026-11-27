FROM python:3.11-slim

WORKDIR /app

# 纯标准库实现，无需第三方依赖
COPY server.py ./
COPY static ./static

ENV HOST=0.0.0.0 PORT=8000
EXPOSE 8000

# 容器内以非 root 用户运行
RUN useradd --create-home --uid 10001 appuser
USER appuser

HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/').status==200 else 1)"

CMD ["python", "server.py"]
