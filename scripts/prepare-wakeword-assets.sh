
#!/usr/bin/env bash
set -euo pipefail

MODEL="sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01"
BASE="https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models"

echo "Downloading Hey ABC model..."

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
  test -f "$SOURCE/$file" || {
    echo "ERROR: Missing $file"
    exit 1
  }
done

python3 -m pip install --user sherpa-onnx sentencepiece pypinyin

printf 'HEY ABC :2.0 #0.25 @HEY_ABC\n' > keywords_raw.txt

sherpa-onnx-cli text2token \
  --tokens "$SOURCE/tokens.txt" \
  --tokens-type bpe \
  --bpe-model "$SOURCE/bpe.model" \
  keywords_raw.txt keywords.txt

DEST="android/app/src/main/assets/$MODEL"
mkdir -p "$DEST"

cp "$SOURCE/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/encoder-epoch-12-avg-2-chunk-16-left-64.onnx"
cp "$SOURCE/decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/decoder-epoch-12-avg-2-chunk-16-left-64.onnx"
cp "$SOURCE/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx" "$DEST/joiner-epoch-12-avg-2-chunk-16-left-64.onnx"
cp "$SOURCE/tokens.txt" "$DEST/tokens.txt"
cp keywords.txt "$DEST/keywords.txt"

echo "SUCCESS: Hey ABC model assets prepared."
