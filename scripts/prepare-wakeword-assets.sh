
#!/usr/bin/env bash
set -euo pipefail

MODEL="sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01"
BASE="https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models"
mkdir -p "$MODEL"

curl -fL "$BASE/$MODEL.tar.bz2" -o model.tar.bz2
tar -xjf model.tar.bz2

SOURCE="$MODEL"
if [ ! -f "$SOURCE/bpe.model" ]; then
  echo "ERROR: bpe.model not found"
  exit 1
fi

python3 -m pip install sherpa-onnx

printf 'HEY ABC :2.0 #0.25 @HEY_ABC\n' > keywords_raw.txt

sherpa-onnx-cli text2token \
  --tokens "$SOURCE/tokens.txt" \
  --tokens-type bpe \
  --bpe-model "$SOURCE/bpe.model" \
  keywords_raw.txt keywords.txt

DEST="android/app/src/main/assets/wakeword"
mkdir -p "$DEST"

cp "$SOURCE/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/encoder.onnx"
cp "$SOURCE/decoder-epoch-12-avg-2-chunk-16-left-64.onnx" "$DEST/decoder.onnx"
cp "$SOURCE/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/joiner.onnx"
cp "$SOURCE/tokens.txt" "$DEST/tokens.txt"
cp keywords.txt "$DEST/keywords.txt"

echo "Wake word assets prepared successfully."
