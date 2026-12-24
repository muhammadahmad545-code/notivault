# Drives the test chat app (scripts/fakechat) on the emulator. Sourced by the test and screenshot scripts.
CHAT_T0=${CHAT_T0:-$(adb shell date +%s | tr -d '\r')}
chat_do() { adb shell am broadcast --include-stopped-packages -n com.whatsapp/test.fakechat.Sender --es data "$(printf %s "$1" | base64 | tr -d '\n')" | grep -q "result=1" || echo "the test chat app failed: $1"; }
# chat_show <title> <group: 0|1> ["<seconds>|<from>|<text>|<photo asset>"...]: every unread message of one chat.
# <seconds> after the start of the test is the message's own time: the same number is the same message.
chat_show() {
  chat_do "$(python3 - "$CHAT_T0" "$@" <<'PY'
import json, sys
t0, title, group, *rows = sys.argv[1:]
out = []
for r in rows:
    at, who, text, *photo = r.split('|')
    m = {'at': (int(t0) + int(at)) * 1000, 'from': who, 'text': text}
    if photo: m['photo'] = photo[0]
    out.append(m)
print(json.dumps({'title': title, 'group': group == '1', 'messages': out}))
PY
)"; }
chat_save() { chat_do "{\"save\":\"$1\",\"asset\":\"$2\"}"; }
chat_delete() { chat_do "{\"delete\":\"$1\"}"; }
