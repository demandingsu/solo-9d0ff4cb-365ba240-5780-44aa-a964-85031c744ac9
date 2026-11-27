#!/usr/bin/env python3
"""剧场灯光走台页 —— 静态页面服务。

只负责用标准库 http.server 提供 static/ 目录，灯光逻辑全部在浏览器端
的原生 JavaScript 中完成（见 static/js/engine.js）。
"""
from __future__ import annotations

import os
from functools import partial
from http.server import SimpleHTTPRequestHandler
from socketserver import TCPServer

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8000"))
BASE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


def main() -> None:
    handler = partial(SimpleHTTPRequestHandler, directory=BASE_DIR)
    with TCPServer((HOST, PORT), handler) as httpd:
        httpd.allow_reuse_address = True
        print(f"剧场灯光走台页已启动: http://{HOST}:{PORT}/ (静态目录 {BASE_DIR})")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n已停止。")


if __name__ == "__main__":
    main()
