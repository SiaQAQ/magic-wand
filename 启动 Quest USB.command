#!/bin/zsh
set -eu
exec "${0:A:h}/启动 M1.command" --quest-usb "$@"
