#!/bin/bash
# LAB ONLY. installs the lab next to a throwaway cache dir and starts a private display
set -e; C=$HOME/.cache/coreload; mkdir -p $C/lab/bin $C/runs $C/tmp; cp -r $GITHUB_WORKSPACE/lab/coreload/. $C/lab/
printf '#!/bin/sh\nexec %s %s/lab/claude-stub.cjs %s/live/launches.jsonl "$@"\n' "$(node -p process.execPath)" $C $C > $C/lab/bin/claude; chmod +x $C/lab/bin/claude
(Xvfb :211 -screen 0 1600x1000x24 -nolisten tcp > $C/xvfb.log 2>&1 &) ; sleep 2
