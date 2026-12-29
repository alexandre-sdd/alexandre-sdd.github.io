#!/bin/bash
set -eu
if [[ "$1" = 4b ]]; then
  export HF_HUB_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 PYTHONDONTWRITEBYTECODE=1
  python=booking/local/venv/bin/python
  cache="$HOME/.cache/ai-lexandre/mlx-080"
  if [[ -d "$cache/lib/python3.13/site-packages/mlx_vlm" ]]; then python="$cache/bin/python"; fi
  exec "$python" booking/vision.py "$HOME/.cache/ai-lexandre/Holo-3.1-4B-4bit" 4b; fi
exit 1
