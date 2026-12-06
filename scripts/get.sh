#!/bin/bash
# usage: get.sh URL OUTFILE [tries]
url="$1"; out="$2"; tries="${3:-8}"
for i in $(seq 1 $tries); do
  c=$(curl -s --max-time 120 -w "%{http_code}" -o "$out.part" "$url")
  if [ "$c" = 200 ]; then mv "$out.part" "$out"; echo "OK $c $out"; exit 0; fi
  if [ "$c" = 404 ]; then rm -f "$out.part"; echo "404 $url"; exit 4; fi
  sleep $((i*5))
done
rm -f "$out.part"; echo "FAIL $c $url"; exit 1
