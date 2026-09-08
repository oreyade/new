#!/usr/bin/env python3
"""起動スクリプト:  python3 run.py [--port 8000] [--host 127.0.0.1]"""

import argparse

from server.http_app import serve


def main():
    parser = argparse.ArgumentParser(description="筋肥大トレーニング管理アプリ (MVP)")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    serve(args.host, args.port)


if __name__ == "__main__":
    main()
