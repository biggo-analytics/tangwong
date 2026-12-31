#!/usr/bin/env bash
# Fresh Ubuntu 24.04 x86_64 host, Python 3.12, existing CUDA driver and local LiteLLM.
set -euo pipefail
cd "$(dirname "$0")"
test "$EUID" -eq 0 || { echo 'Run on the VM as root.' >&2; exit 1; }
python3 -c 'import sys; assert sys.version_info[:2] == (3, 12)'
nvidia-smi --query-gpu=name,memory.free --format=csv
test -c /dev/nvidia-uvm
test -r /etc/llm/litellm.env
asr=/srv/tangwong-asr
gateway=/srv/tangwong-asr-gateway
for path in "$asr" "$gateway" /etc/tangwong-asr; do
    if [[ -e "$path" ]]; then
        echo "Existing installation at $path. Follow the upgrade instructions." >&2
        exit 1
    fi
done

create_env() {
    local user=$1 directory=$2 lock=$3
    useradd -r -d "$directory" -s /usr/sbin/nologin -U "$user"
    install -d -m 0750 -o root -g "$user" "$directory"
    install -d -m 0750 -o "$user" -g "$user" "$directory/.venv"
    install -m 0644 "$lock" "$directory/"
    echo 'uv==0.14.0 --hash=sha256:db600d1278ae358b79cad74f956e1e147a9d234303dbf67c2749bb9f0446bb66' > "$directory/uv.txt"
    chmod 0644 "$directory/uv.txt"
    (
        cd "$directory"
        runuser -u "$user" -- python3 -m venv .venv
        runuser -u "$user" -- .venv/bin/pip install --disable-pip-version-check --no-cache-dir --require-hashes -r uv.txt
        runuser -u "$user" -- .venv/bin/uv --no-cache pip install --require-hashes --python .venv/bin/python -r "$lock"
        runuser -u "$user" -- .venv/bin/uv --no-cache pip check --python .venv/bin/python
    )
    chown -R "root:$user" "$directory/.venv"
}

create_env tangwong-asr "$asr" requirements.txt
create_env tangwong-gateway "$gateway" gateway-requirements.txt
install -d -m 0750 -o root -g tangwong-asr "$asr/models"

fetch() {
    local source=$1 file=$2 checksum=$3
    local dest="$asr/models/$file"
    runuser -u tangwong-asr -- curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 \
        "https://huggingface.co/geniustree/$source" > "$dest.part"
    echo "$checksum  $dest.part" | sha256sum --check
    chown root:tangwong-asr "$dest.part"
    chmod 0640 "$dest.part"
    mv "$dest.part" "$dest"
}

# The contributor notices include the applicable upstream terms. Ship neither weights nor audio.
offline=pruksa/resolve/93b82e508fd9ede460cafc64e3742362cc2be490
stream=pruksa-stream/resolve/596e156513faa9fa5fbb5b16d107f6c19e933928
fetch "$offline/NOTICE" NOTICE.pruksa 71afb150a9726860cafad5b1a0e91e03be9aeab5bb6b24572a605a0986bfd124
fetch "$stream/NOTICE" NOTICE.pruksa-stream f47c02bd9230f834e533c76a53c59453fd46111a0966d192f48a0a006ef8bcac
fetch "$stream/LICENSE-NVIDIA-OPEN-MODEL.pdf" LICENSE-NVIDIA-OPEN-MODEL.pdf 4d2fb590aa9b30c47f2058bff17291df7fa2aa0c1bd775a20703da9bb267cfab
fetch "$offline/pruksa_v3_offline.nemo" pruksa_v3_offline.nemo 003e807a83f658013684c32da4d8f4fd2eae8c7f597d3492830d14e61f1dae25
fetch "$stream/pruksa_v3_stream_560ms.nemo" pruksa_v3_stream_560ms.nemo 63952899ff045cf921271787ce5f0f07bb34a01a835ec77fe85113f8553d0fed

install -m 0644 engine.py server.py benchmark.py "$asr/"
install -m 0644 gateway.py summary.py tasks.py ../../packages/meeting/vocabulary.json provision_gateway.py "$gateway/"
python3 -I "$gateway/provision_gateway.py"
install -m 0644 tangwong-asr.service tangwong-gateway.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now tangwong-asr tangwong-gateway
for attempt in {1..90}; do
    if curl -fs --max-time 2 http://127.0.0.1:8775/health; then
        echo
        test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8776/internal/tangwong/v1/transcribe)" = 401
        exit 0
    fi
    sleep 2
done
echo 'ASR has not finished GPU warm-up. Check the service journal.' >&2
exit 1
