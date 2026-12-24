#!/bin/bash
# LAB ONLY
cd ~/.cache/coreload/lab; N=$2; export LAB_FIX=1; O=(MDY YDM DYM MYD YMD DMY)
one(){ timeout ${T:-3000} node run.mjs "$1" "$2" "${@:3}" > ../runs/$1.out 2>&1; echo "$1 rc $?"; grep -v '^{' ../runs/$1.out | tail -12; }
case $1 in
 aa) o="M Y"; [ $((N%2)) = 0 ] && o="Y M"; for a in $o; do for k in 1 2; do one aa$N-$k-$a $a; done; done;;
 rounds) for a in $(echo ${O[$((N-1))]} | fold -w1); do one r$N-$a $a 10 30; done;;
 typing) F=$(grep -l DeferRendererTasksAfterInput $LAB_W/out/main/chunks/*.js); unset LAB_FIX
  for i in 1 2 3 4 5 6; do for f in quiet flood; do [ $(((i+N)%2)) = 1 ] && o="off on" || o="on off"; for v in $o; do [ $v = off ] && sed -i 's/DeferRendererTasksAfterInput/XeferRendererTasksAfterInput/g' $F; timeout 200 node echo.mjs D $N-$i-$v $f; sed -i 's/XeferRendererTasksAfterInput/DeferRendererTasksAfterInput/g' $F; done; done; [ $i -le 3 ] && timeout 200 node echo.mjs M $N-$i-main quiet; done;;
 busy) F=$(grep -l DeferRendererTasksAfterInput $LAB_W/out/main/chunks/*.js); unset LAB_FIX; O=("main off on" "on main off" "off on main" "main on off" "off main on" "on off main")
  for i in 1 2 3 4 5 6; do for v in ${O[$(((i+N)%6))]}; do a=D; [ $v = main ] && a=M; [ $v = off ] && sed -i 's/DeferRendererTasksAfterInput/XeferRendererTasksAfterInput/g' $F; timeout 200 node echo.mjs $a $N-$i-$v flood; sed -i 's/XeferRendererTasksAfterInput/DeferRendererTasksAfterInput/g' $F; done; done;;
 profile) export SCALE=0.5 IDLE_S=20; P=$HOME/.cache/coreload/runs; mkdir -p $P/y; printf '#!/bin/bash\nexport BUN_OPTIONS="--smol --cpu-prof --cpu-prof-dir=%s/y"\nexec %s/.cache/coreload/core/orca-runtime-core "$@"\n' $P $HOME > ../prof-core; chmod +x ../prof-core
  for a in M D; do LAB_CPU_PROF=$P/$a.cpuprofile one prof-$a $a; done; CORE_BIN=$HOME/.cache/coreload/prof-core one prof-Y Y;;
esac
exit 0
