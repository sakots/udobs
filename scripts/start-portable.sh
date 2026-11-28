#!/bin/sh
# PATH上のNodeや外部コマンドに依存せず、配布物の場所を設定・ログの基準にする。
case "$0" in
  */*) CDPATH= cd -- "${0%/*}" || exit 1 ;;
esac
"./runtime/node" "./dist/src/index.js" "$@"
