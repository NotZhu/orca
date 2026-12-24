#!/bin/bash
# 12 git projects x 25 worktrees, 20 plain folders; synthetic content only
set -e; C=~/.cache/coreload/corpus; rm -rf $C; mkdir -p $C; n=0
for r in $(seq -w 1 12); do R=$C/p$r/repo; mkdir -p $R; cd $R; git init -q -b main; git config user.email lab@example.invalid; git config user.name Lab; git config gc.auto 0
 for d in $(seq 1 15); do mkdir -p src/area$d; for f in $(seq 1 20); do for l in $(seq 1 40); do echo "export const v${d}_${f}_$l = $l"; done > src/area$d/f$f.ts; done; done; echo "# project $r" > README.md; git add -A; git commit -qm init
 for w in $(seq 1 25); do n=$((n+1)); N=$(printf %04d $n); git worktree add -q -b wt-$N $C/p$r/wt/wt-$N main; done; done
for f in $(seq -w 1 20); do mkdir -p $C/folders/folder-$f; echo notes > $C/folders/folder-$f/notes.txt; done
