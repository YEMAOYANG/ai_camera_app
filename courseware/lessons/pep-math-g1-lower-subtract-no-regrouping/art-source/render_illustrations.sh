#!/bin/sh
# Crop the approved nursery artwork and compose it with the exact math overlays.
set -eu
cd "$(dirname "$0")"
mkdir -p ../assets
root=../assets
scene=imagegen/seedling-station-welcome.png
yard=imagegen/seedling-game-art.png
props=imagegen/seedling-props.png

render() {
  ffmpeg -nostdin -hide_banner -loglevel error -y "$@"
}

render -i "$scene" -i "$root/welcome-diagram.png" \
  -filter_complex "[0:v]scale=960:-1[bg];[1:v]scale=560:-1[diagram];[bg][diagram]overlay=(W-w)/2:H-h-6" \
  -frames:v 1 "$root/seedling-station-welcome.png"
render -i "$yard" -i "$root/review-diagram.png" \
  -filter_complex "[0:v]scale=960:-1[bg];[1:v]scale=900:-1[diagram];[bg][diagram]overlay=(W-w)/2:(H-h)/2" \
  -frames:v 1 "$root/seedling-review-map.png"
render -i "$yard" -vf 'crop=1536:864:0:77,scale=960:-1' -frames:v 1 "$root/seedling-delivery-yard.png"
render -i "$yard" -vf 'crop=1536:864:136:0,scale=960:-1' -frames:v 1 "$root/seedling-marble-yard.png"

sprite() {
  render -i "$props" \
    -vf "crop=443:443:$2:$3,format=rgba,colorkey=0xffffff:0.12:0.08,scale=188:188" \
    -frames:v 1 "$root/$1.png"
}
sprite seedling-cart 0 0
sprite seedling-traffic 443 0
sprite station-flower 886 0
sprite station-leaf 1329 0
sprite station-sun 0 443
sprite seedling-badge 443 443
sprite seedling-marble 886 443
