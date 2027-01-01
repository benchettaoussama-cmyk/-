#!/usr/bin/env bash
# يبني نواة المكيفات من مصدر IRremoteESP8266. الاستعمال: build.sh <مجلد المكتبة>  (يلزم em++ في PATH)
set -euo pipefail
LIB=$(cd "$1" && pwd); cd "$(dirname "$0")"
OBJ=${OBJ:-$(mktemp -d)}
F="-Os -std=gnu++17 -fno-rtti -fno-exceptions -DUNIT_TEST -D_IR_LOCALE_=en-AU -Ishim -I$LIB/src -w"
export F OBJ
ls "$LIB"/src/*.cpp | xargs -P"$(nproc)" -I{} sh -c 'em++ $F -c "{}" -o "$OBJ/$(basename "{}" .cpp).o"'
L="-Os -fno-rtti -fno-exceptions -sENVIRONMENT=web,node -sMODULARIZE -sSINGLE_FILE -sALLOW_MEMORY_GROWTH -sEXPORTED_RUNTIME_METHODS=HEAP32,UTF8ToString -sWASM_BIGINT=0"
em++ $F ir.cpp "$OBJ"/*.o $L -sEXPORT_NAME=IrCore -o ../web/ircore.js &
em++ $F -DDECODER ir.cpp "$OBJ"/*.o $L -sEXPORT_NAME=IrDecoder -o ../tests/irdecoder.cjs &
wait; ls -la ../web/ircore.js ../tests/irdecoder.cjs
