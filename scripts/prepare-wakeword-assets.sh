
#!/usr/bin/env bash
set -euo pipefail

MODEL="sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/${MODEL}.tar.bz2"
WORK="wakeword-model"
ASSETS="android/app/src/main/assets/wakeword"

mkdir -p "$WORK" "$ASSETS"

echo "Downloading official English keyword model..."
curl -fL "$URL" -o "$WORK/model.tar.bz2"

tar -xjf "$WORK/model.tar.bz2" -C "$WORK"

SOURCE="$WORK/$MODEL"

if [ ! -f "$SOURCE/tokens.txt" ] || [ ! -f "$SOURCE/en.phone" ]; then
  echo "ERROR: Required model files are missing."
  exit 1
fi

python3 -m pip install --user sherpa-onnx

printf 'HEY ABC @HEY_ABC\n' > "$WORK/keywords_raw.txt"

python3 -m sherpa_onnx.cli text2token \
  --tokens "$SOURCE/tokens.txt" \
  --tokens-type phone \
  --lexicon "$SOURCE/en.phone" \
  "$WORK/keywords_raw.txt" \
  "$WORK/keywords.txt"

cp "$SOURCE/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$ASSETS/encoder.onnx"
cp "$SOURCE/decoder-epoch-12-avg-2-chunk-16-left-64.onnx" "$ASSETS/decoder.onnx"
cp "$SOURCE/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$ASSETS/joiner.onnx"
cp "$SOURCE/tokens.txt" "$ASSETS/tokens.txt"
cp "$WORK/keywords.txt" "$ASSETS/keywords.txt"

echo "Wake word model assets prepared."
