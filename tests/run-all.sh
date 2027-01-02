#!/usr/bin/env bash
# Builds index.html from src/ and runs every end-to-end test at laptop and phone sizes.
set -euo pipefail
cd "$(dirname "$0")"
python3 ../tools/build.py ../src/npi-projects.html ../index.html
mkdir -p out out6
run(){ echo "=== $*"; node "$@"; }
run --test bootstrap-owner.test.js
run bootstrap-owner.browser.js
run smoke.js
for t in t1 t2 t3 t4 t5 t6 t10 t11 t12 t13 t14 t15 t16 t17 t18 t20 t21 t22 t23 t24 t25 t26 t27 t28 t30 t31 t32; do run $t.js; done
run ai-server.browser.js
run t7.js; run t7.js 390 844
run t9.js; run t9.js 390 844
run t8.js; run t8.js 390 844
