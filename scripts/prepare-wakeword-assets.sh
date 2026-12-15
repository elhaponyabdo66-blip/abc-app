
#!/usr/bin/env bash
set -euo pipefail

MODEL="sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01"
BASE="https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models"

echo "Downloading English wake word model..."

curl -fL "$BASE/$MODEL.tar.bz2" -o model.tar.bz2
tar -xjf model.tar.bz2

SOURCE="$MODEL"

for file in \
  bpe.model \
  tokens.txt \
  encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx \
  decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx \
  joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx
do
  if [ ! -f "$SOURCE/$file" ]; then
    echo "ERROR: Missing model file: $file"
    exit 1
  fi
done

echo "Installing sherpa-onnx and required libraries..."

python3 -m pip install --user sherpa-onnx sentencepiece pypinyin

printf 'HEY ABC :2.0 #0.25 @HEY_ABC\n' > keywords_raw.txt

echo "Converting wake word to BPE tokens..."

sherpa-onnx-cli text2token \
  --tokens "$SOURCE/tokens.txt" \
  --tokens-type bpe \
  --bpe-model "$SOURCE/bpe.model" \
  keywords_raw.txt keywords.txt

DEST="android/app/src/main/assets/wakeword"
mkdir -p "$DEST"

cp "$SOURCE/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/encoder.onnx"
cp "$SOURCE/decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/decoder.onnx"
cp "$SOURCE/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/joiner.onnx"
cp "$SOURCE/tokens.txt" "$DEST/tokens.txt"
cp keywords.txt "$DEST/keywords.txt"
cp "$SOURCE/bpe.model" "$DEST/bpe.model"

echo "SUCCESS: Hey ABC model assets prepared."
