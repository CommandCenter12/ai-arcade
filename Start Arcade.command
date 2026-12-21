#!/bin/bash
# Double-click this file to start the arcade. Close this window to stop it.
cd "$(dirname "$0")"
# Stop an old arcade if one is still running, so this one can start
lsof -ti tcp:8000 -sTCP:LISTEN | xargs kill 2>/dev/null
sleep 1
(sleep 2 && open http://localhost:8000) &
python3 server.py
