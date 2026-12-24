#!/bin/sh
# Switches the nightly report on. Run it once on the server, in the folder with docker-compose.yml:  sh tools/report-mail.sh
# The key is typed or pasted here, is not shown, and is kept only in .env on this machine.
set -eu
[ -f .env ] || { echo "Is folder mein .env nahi hai. Pehle game ke folder mein jao."; exit 1; }
to=$(sed -n 's/^REPORT_TO=//p' .env | tail -1)
if [ -n "$to" ]; then echo "Report is email pe jayegi: $to"; else printf 'Report kis email pe chahiye (Resend account wala email): '; read -r to; fi
case "$to" in *@*.*) ;; *) echo "Yeh email sahi nahi lag raha."; exit 1;; esac
printf 'Resend ki key yahan paste karo aur Enter dabao (dikhegi nahi): '
trap 'stty echo 2>/dev/null || true' EXIT INT TERM
stty -echo 2>/dev/null || true; read -r key; stty echo 2>/dev/null || true; echo
case "$key" in re_*) ;; *) echo "Key re_ se shuru hoti hai. Kuch badla nahi gaya."; exit 1;; esac
umask 077
grep -v -e '^REPORT_TO=' -e '^RESEND_API_KEY=' .env > .env.new || true
printf 'REPORT_TO=%s\nRESEND_API_KEY=%s\n' "$to" "$key" >> .env.new
mv .env.new .env
docker compose up -d server
echo "Ho gaya. Pehli report aaj raat 12 ke baad aayegi. Abhi dekhni ho toh admin page pe 'Mail it to me' dabao."
