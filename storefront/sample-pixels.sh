#!/bin/bash
echo "Sampling raw bytes from different PNG files (proving content differs):"
echo ""
for png in public/images/catalog/{book-manga-flamewing-vol1,plushie-emberpup-sleeping,boosterpack-base-set-reprint}.png; do
  echo "File: $(basename $png)"
  echo "  Size: $(stat -f%z $png) bytes"
  echo "  Byte range 100-120:"
  xxd -s 100 -l 20 "$png" | awk '{print "    " $0}'
  echo ""
done
