#!/bin/sh
set -eu
[ "${1:-}" = --approved ] && [ -f "${2:-}" ] && [ -f "${2:-}.json" ] || { echo 'Pass --approved ENCRYPTED_BACKUP S3_URI'; exit 1; }
case "$2" in *.enc) ;; *) exit 1;; esac
case "${3:-}" in s3://?*/*) ;; *) echo 'Explicit backup S3 destination required'; exit 1;; esac
aws s3 cp "$2" "$3" --sse AES256 --only-show-errors
aws s3 cp "$2.json" "$3" --sse AES256 --only-show-errors
echo 'Encrypted backup and integrity metadata copied off-host; keep the encryption key separately.'
