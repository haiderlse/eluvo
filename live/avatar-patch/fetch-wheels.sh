#!/usr/bin/env bash
# Resumable, hash-verified download of every file in the given list(s) into one directory (the "wheelhouse").
#   fetch-wheels.sh DEST_DIR PROGRESS_LOG LIST [LIST...]
# Each list line: "URL SHA256 SIZE" ('#' lines are comments). Safe to re-run: verified files are skipped, partial
# files resume, and a file another aria2c is already fetching is left to that process.
#
# Why: on this line a single HTTP connection to PyPI / pypi.nvidia.com gets 20-150 KB/s and stalls, while 16 parallel
# range connections get ~1 MB/s, and IPv6 to PyPI is dead. So: aria2c, IPv4 only, 16 connections per big file,
# 4 files at once. Falls back to curl -4 -C - (resumable, retried) when aria2c is not installed.
# pypi.nvidia.com is on Akamai and the edge matters: the one the local resolver handed out gave 200 KB/s over 16
# connections, while the edge 1.1.1.1 returns gave 14 MB/s over 4. So aria2c resolves through FETCH_DNS (default
# 1.1.1.1; set FETCH_DNS= to use the system resolver).
#
# aria2c writes ranges at scattered offsets, so a partial file is sparse and its apparent size means nothing.
# A file counts as done only when no .aria2 control file is left AND its SHA-256 matches. The progress log gets one
# line every 30 s: "HH:MM:SS  <done>/<total> files  <MB on disk (du)>/<MB total> MB  <KB/s>".
#
# Bounded: each file gets at most FETCH_MAX_TRIES download rounds (default 200; each round is one aria2c run with up
# to 20 retries). A file that is still missing after that (a dead URL, say) stops the script with exit 1 and its name.
# When a round fails and the target drive has less than FETCH_MIN_FREE_MB free (default 512), the script stops with
# exit 2 and says the drive is full, instead of retrying into a full disk.
set -u
DEST="$1"; PROG="$2"; shift 2
mkdir -p "$DEST/.verified"
ENTRIES="$(mktemp)"; trap 'rm -f "$ENTRIES" "$ENTRIES".*' EXIT
# name url sha size
cat "$@" | grep -v '^[[:space:]]*#' | awk 'NF>=2 {n=$1; sub(/.*\//,"",n); print n, $1, $2, (NF>=3 ? $3 : 0)}' > "$ENTRIES"
TOTAL=$(wc -l < "$ENTRIES")
TOTAL_MB=$(awk '{s+=$4} END {printf "%d", s/1048576}' "$ENTRIES")
ARIA_OPTS=(--disable-ipv6=true -c --max-tries=20 --retry-wait=5 --timeout=20 --connect-timeout=15
           --file-allocation=none --auto-file-renaming=false --allow-overwrite=false
           --console-log-level=warn --summary-interval=0 -d "$DEST")
FETCH_DNS="${FETCH_DNS-1.1.1.1}"
MAX_TRIES="${FETCH_MAX_TRIES:-200}"
MIN_FREE_MB="${FETCH_MIN_FREE_MB:-512}"
declare -A TRIES=()
[ -n "$FETCH_DNS" ] && ARIA_OPTS+=(--async-dns=true --async-dns-server="$FETCH_DNS")

# done = complete (no control file) and hash-verified; the verification is cached by size+mtime so a 2.9 GB
# file is not re-hashed every 30 s.
is_done() {  # name sha
  local f="$DEST/$1" c="$DEST/.verified/$1" stamp
  [ -f "$f" ] && [ ! -e "$f.aria2" ] || return 1
  stamp="$2 $(stat -c '%s %Y' "$f")"
  [ -f "$c" ] && [ "$(cat "$c")" = "$stamp" ] && return 0
  echo "$2  $f" | sha256sum -c --status 2>/dev/null || return 1
  echo "$stamp" > "$c"
}
fetched_elsewhere() { pgrep -f -- "aria2c .*-o $1( |\$)" >/dev/null 2>&1; }

report() {
  local prev=-1 now n got kb rate
  while true; do
    n=0; got=0
    while read -r name url sha size; do
      is_done "$name" "$sha" && n=$((n+1))
      [ -f "$DEST/$name" ] && { kb=$(du -sk "$DEST/$name" | cut -f1); got=$((got+kb)); }
    done < "$ENTRIES"
    if [ "$prev" -ge 0 ]; then rate=$(( (got-prev)/30 )); else rate=0; fi; prev=$got
    printf '%s  %s/%s files  %s/%s MB  %s KB/s\n' "$(date +%T)" "$n" "$TOTAL" $((got/1024)) "$TOTAL_MB" "$rate" >> "$PROG"
    [ "$n" -ge "$TOTAL" ] && return 0
    sleep 30
  done
}
report & REP=$!

# On a failed round: stop with a clear message if the drive is (nearly) full.
check_disk() {  # aria2c exit code
  local free_mb
  free_mb=$(( $(df -Pk "$DEST" | awk 'NR==2 {print $4}') / 1024 ))
  if [ "$1" -eq 9 ] || [ "$free_mb" -lt "$MIN_FREE_MB" ]; then
    echo "ERROR: the drive holding $DEST is full ($free_mb MB free, need at least $MIN_FREE_MB MB)." >&2
    echo "       Free some space (df -h $DEST) and re-run; partial files resume." >&2
    kill "$REP" 2>/dev/null; exit 2
  fi
}

round=0
while true; do
  : > "$ENTRIES.in"; pending=0; waiting=0
  while read -r name url sha size; do
    is_done "$name" "$sha" && continue
    pending=$((pending+1))
    f="$DEST/$name"
    # complete but wrong (no control file, hash mismatch, full size): corrupt, start over
    if [ -f "$f" ] && [ ! -e "$f.aria2" ] && ! fetched_elsewhere "$name" && [ "$size" -gt 0 ] \
       && [ "$(stat -c %s "$f")" -ge "$size" ]; then echo "hash mismatch, refetching $name" >&2; rm -f "$f"; fi
    if fetched_elsewhere "$name"; then waiting=$((waiting+1)); continue; fi
    TRIES[$name]=$(( ${TRIES[$name]:-0} + 1 ))
    if [ "${TRIES[$name]}" -gt "$MAX_TRIES" ]; then
      echo "ERROR: gave up on $name after $MAX_TRIES download rounds (dead URL? $url)" >&2
      kill "$REP" 2>/dev/null; exit 1
    fi
    conns=16; [ "$size" -gt 0 ] && [ "$size" -lt 20000000 ] && conns=4
    printf '%s\n  out=%s\n  checksum=sha-256=%s\n  split=%s\n  max-connection-per-server=%s\n  min-split-size=1M\n' \
      "$url" "$name" "$sha" "$conns" "$conns" >> "$ENTRIES.in"
  done < "$ENTRIES"
  [ "$pending" -eq 0 ] && break
  round=$((round+1))
  if [ -s "$ENTRIES.in" ]; then
    if command -v aria2c >/dev/null 2>&1; then
      aria2c "${ARIA_OPTS[@]}" -j4 -i "$ENTRIES.in" >&2; rc=$?
      if [ "$rc" -ne 0 ]; then check_disk "$rc"; echo "aria2c round $round exited $rc, retrying" >&2; fi
    else
      awk '/^[a-z]+:\/\// {u=$1} /out=/ {sub(/.*out=/,""); print u, $0}' "$ENTRIES.in" | while read -r u o; do
        curl -4 -L -C - --retry 20 --retry-all-errors --retry-delay 5 --connect-timeout 15 \
             --speed-limit 1000 --speed-time 60 -sS -o "$DEST/$o" "$u" >&2 || check_disk $?
      done || exit $?   # check_disk ran in the pipeline's subshell
    fi
  fi
  sleep 5
done
wait "$REP"
echo "wheelhouse complete: $DEST ($TOTAL files verified)" >&2
