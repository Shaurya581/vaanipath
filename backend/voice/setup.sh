#!/bin/sh
# Installs the natural demo voice into node_modules/.cache (about 3 GB). Nothing is installed system-wide.
set -eu
cd "$(dirname "$0")"
mkdir -p ../node_modules/.cache/vaanipath/voice
home=$(cd ../node_modules/.cache/vaanipath/voice && pwd)
/usr/bin/python3 -m venv "$home/tools"
"$home/tools/bin/pip" install --quiet uv==0.14.0
export UV_PYTHON_INSTALL_DIR="$home/python"
"$home/tools/bin/uv" venv --allow-existing --python 3.12 "$home/env"
"$home/tools/bin/uv" pip install --python "$home/env/bin/python" -r requirements.txt
"$home/env/bin/python" speak.py --download "$home/models"
echo "Natural voice is ready. Restart the backend to use it."
