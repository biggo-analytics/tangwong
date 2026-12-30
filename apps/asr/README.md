# Thai speech service

[ภาษาไทย](README.th.md)

The [private speech Worker](../speech/README.md) calls one authenticated gateway. Existing application permissions, speaker identity, room access, transcript retention and Slack delivery stay in TangWong. This service has no Slack credentials. It reads audio into memory, returns drafts and never writes recordings or transcript content to its application logs. The gateway passes numbered utterances to a local Pathumma service. The words themselves may contain personal information even with numeric labels. A request for changes to a task board also carries display names and card titles.

## Components

| Service            | Loopback port | Responsibilities                                                                                                                                                                                      |
| ------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tangwong-asr`     | 8775          | One CUDA process for Pruksa v3 Offline (beam 6) and Pruksa-Stream v3 (greedy previews every 560 ms). Final decoding uses the whole utterance.                                                         |
| `tangwong-gateway` | 8776          | Check a dedicated bearer before reading bodies, enforce capacity and route only the three paths below.                                                                                                |
| Existing LiteLLM   | 4000          | Use `pathumma-4.1-35b` with thinking off to summarize each speaker’s work and to propose changes to a task board. The key permits only chat completions, two concurrent requests and 30 requests/min. |

The gateway path prefix is `/internal/tangwong/v1`. The private Worker sends `Authorization: Bearer <secret>` and `User-Agent: TangWong-Speech/1.0`. The gateway never passes its bearer or client headers to either backend.

- `POST /transcribe` receives `application/octet-stream`, mono 16 kHz PCM16LE, 0.1 to 10 s (3,200 to 320,000 bytes). It returns `{"text":"…"}`. The service accepts 32 active requests including live sockets. It groups up to eight completed clips over 8 ms. An unavailable GPU makes the caller use the existing Paxa fallback.
- `GET /stream` upgrades to WebSocket. One socket handles one utterance. Send binary PCM frames and a final text frame containing `end`. Responses are `{"text":"…","final":false}` previews and one `{"text":"…","final":true}`. Limits are 8 sockets, 1,024 frames, 10 s of audio, 5 s idle and 25 s total. Only a client that opens this socket receives previews. TangWong does not open it: the private Worker answers 404 for this path.
- `POST /summarize` accepts 1–96 numbered passages in `clips`, each with a unique positive integer ID, a positive speaker number and up to 500 UTF-16 code units of text. The total limit is 12,000 units. TangWong can combine adjacent clips from the same microphone into a passage. The optional `format` field selects the response described below.
- Only loopback `GET http://127.0.0.1:8775/health` reports readiness, the open requests and sockets, and the number of failed batches. It opens after CUDA warm-up. Digital silence is suppressed. Background noise and overlapping audio on a shared microphone can create errors.

### Limits and fallback

A request passes the [private Worker](../speech/gateway.mjs), then the gateway, then the GPU process or the model. Each step has its own limits. The private Worker counts requests in each of its running copies, the gateway for the whole site.

| Request                            | At once                | Time                                                                         | When the GPU host is full, slow or away                                                                                                                                                                        |
| ---------------------------------- | ---------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transcribe a clip                  | 32                     | 6.5 s in the private Worker, 10 s in the gateway, 8 s in the GPU process     | The private Worker gives the same clip to the Paxa container                                                                                                                                                   |
| Summary by speaker (`recap`)       | 2, shared with `tasks` | 38 s in the private Worker, 32 s in the gateway for all model calls together | There is no second service. The draft shows only saved tasks and updates and says **AI ไม่พร้อม** ("AI is not ready")                                                                                            |
| Changes for a task board (`tasks`) | The same 2             | 57 s in the private Worker, 52 s in the gateway for all model calls together | There is no second service. TangWong tries again five times within about 45 minutes. If it has found nothing by then, it says **ผู้ช่วยยังไม่พร้อม** ("The assistant is not ready yet") and the board stays as it is |

- A clip goes to the GPU only when both gateway secrets of the private Worker are valid and the page sends `X-Meeting-ASR: gpu-v1`. Tabs that were opened before this header existed keep using Paxa.
- [Paxa](../speech/backend.mjs) runs in one container for the whole site, with one virtual CPU and 2 GiB of memory. It takes eight clips at once and stops after two minutes without a request. The next clip then waits up to 8 s for it to start.
- The private Worker checks every request and every answer once more and is stricter than the gateway. Passages are numbered from 1 without gaps, a speaker number is at most 96, a JSON body is at most 65,536 bytes (the gateway reads up to 96,000), and `due` on a card is empty or `YYYY-MM-DD`. An answer that breaks these rules counts as a failure.

### Thai summaries by speaker

For a new draft, pass `"format":"recap"` alongside `clips`. Example request and possible response follow.

```json
{ "format": "recap", "clips": [{ "id": 1, "speaker": 1, "text": "เอ่อ เดี๋ยวพรุ่งนี้จะทดสอบหน้าค้นหาอีกทีครับ" }] }
```

```json
{ "recap": [{ "clips": [1], "kind": "next", "text": "ทดสอบหน้าค้นหาอีกครั้งพรุ่งนี้" }], "partial": false }
```

Each of up to 48 points cites 1–6 distinct passage IDs from a single speaker. The app resolves those references to the microphone owner. Each point has one line of generated Thai text up to 180 UTF-16 code units. The categories are `work`, `done`, `pending`, `next`, `help` and `important`. A true `partial` flag warns of incomplete coverage. Even with a false flag, a paraphrase can change the meaning. Review task status and requests against the transcript before sharing.

The Worker batches at most 48 passages and 8,000 UTF-16 units at a time. For matching [vocabulary](../../packages/meeting/vocabulary.json) and context, the model can select numbered substitutions before drafting. A separate model pass checks the draft against its sources. The gateway shares a 32-second deadline across these stages per batch. A whole draft gets 105 seconds, and the page shows how many passages were read in that time. Optional `edits` list the `clip`, `alias` and `term` applied only to the draft. Stored transcripts stay intact. Optional `skipped` lists the passage IDs the gateway excluded before inference. These do not count toward processed coverage and cannot be cited. Use only public, non-personal project and technical terminology in this file. Update it on both the VM and the Worker and rerun the [comparison](benchmarks/README.md).

Omitting `format` preserves the previous response, for example `{"points":[{"clip":1,"kind":"next","text":"พรุ่งนี้จะทดสอบ"}]}`. This mode returns up to 48 verbatim excerpts of at most 180 units in the first five categories.

### Changes for a task board

`"format":"tasks"` reads a meeting for the task board its room is linked to ([ADR 0051](../../docs/adr/0051-meeting-to-boards.en.md)). Besides `clips` it takes `people` (1–64, display names of up to 40 units) and `cards` (up to 60, titles of up to 100 units, up to eight people each). All three are numbered from 1 without gaps, and every `speaker` and `who` is the number of a person. A card's `stage` is the purpose of its column: `backlog`, `todo`, `doing`, `review`, `done` or empty.

```json
{
  "format": "tasks",
  "people": [{ "id": 1, "name": "ต้น" }, { "id": 2, "name": "แพรว" }],
  "cards": [{ "id": 1, "title": "แก้หน้าค้นหา", "who": [1], "stage": "doing", "due": "" }],
  "clips": [
    { "id": 1, "speaker": 1, "text": "หน้าค้นหาแก้เสร็จแล้วครับ แพรวทำป้ายให้หน่อยภายในวันศุกร์" },
    { "id": 2, "speaker": 2, "text": "ได้ค่ะ" }
  ]
}
```

```json
{
  "tasks": [
    {
      "clips": [1],
      "op": "done",
      "card": 1,
      "name": "",
      "who": [],
      "title": "",
      "text": "แก้หน้าค้นหาเสร็จแล้ว",
      "due": "",
      "stage": "done",
      "verdict": "ok"
    },
    {
      "clips": [1, 2],
      "op": "new",
      "card": 0,
      "name": "แพรว",
      "who": [2],
      "title": "ทำป้าย",
      "text": "แพรวทำป้าย",
      "due": "ภายในวันศุกร์",
      "stage": "todo",
      "verdict": "ok"
    }
  ],
  "partial": false
}
```

- Up to 40 proposals, each citing 1–6 passages. `text` has at most 240 units, `title` 120, `due` 60 and `name` 40, and `who` at most four numbers. `op` is `new`, `done`, `progress`, `blocked`, `help`, `due`, `assign`, `reopen` or `cancel`. `card` is 0 only for `new`. Work that came up in the same meeting has no number yet: when somebody joins it, takes it or reports on it, it comes back as `new` with its sentence as the title.
- `name` is what the meeting called the person and `who` the numbers it may mean. `due` repeats the words for a date as they were spoken. The caller works out the day.
- Passages that give orders to a model are left out and listed in `skipped`. The filter is narrower than the one of the recap, which also leaves out “สรุปว่า…” and “ลูกค้าตอบมาว่า…”: that is how a meeting decides things.
- `verdict` is the second pass over the draft: `ok`, `maybe` or `no`. It is an opinion, not a permission. The application Worker checks every proposal against the words it cites before a card changes.
- The stages share 52 seconds per request, so the unit waits up to 60 seconds for open requests when it stops. A meeting of the [test set](benchmarks/README.md) took 2.4 seconds (median), and a meeting of ten minutes about 20 seconds in three requests.
- A gateway without this format answers 400, and TangWong says that the assistant is not ready.

## Deploy to a fresh host

NeMo depends on TensorBoard, which requires Pillow. [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) affects Pillow through 13.0.0. Until a fixed release is available the installer builds the [upstream fix from PR 10641](https://github.com/python-pillow/Pillow/commit/f1d7ae17507a9131ee5f7599dd045a6ef4d40e08) as `13.1.0.dev0`. The requirement pins the commit and SHA-256 of the source archive. Switch to a fixed release after repeating the build and speech checks.

Building Pillow needs a C compiler, Python 3.12 headers, zlib and JPEG headers and libraries (Ubuntu packages `build-essential`, `python3.12-dev`, `zlib1g-dev`, `libjpeg-turbo8-dev`). On a shared host with the matching JPEG runtime, the development package can be extracted privately with `dpkg-deb -x` after verifying the package checksum against the signed package index. Set `C_INCLUDE_PATH` and `LIBRARY_PATH` for the build user to point at the extracted headers and library directory. Verify `libjpeg.so` resolves to the matching runtime and confirm `PIL.features.check("jpg")` and `PIL.features.check("zlib")` in the new environment.

1. Use Ubuntu 24.04 x86-64 with Python 3.12, venv, curl, systemd and CUDA-capable NVIDIA drivers. Keep room on the GPU for both models alongside existing workloads. The PyTorch allocator cap of 21% leaves driver and library allocations outside the cap. The observed A100 profile used about 5.8 GiB after testing. Measure again on the target hardware.
2. Verify the local LiteLLM instance serves the model above from port 4000. Confirm `turn_off_message_logging: true`, `store_prompts_in_spend_logs: false` and no prompt forwarding elsewhere. The one-time provisioner expects its local master setting in `/etc/llm/litellm.env`. The services only receive the two scoped credentials via systemd.
3. On the VM run `sudo bash apps/asr/install.sh` from a reviewed checkout. This creates separate non-root accounts, installs pinned packages, downloads and verifies model weights and notices, and starts the two local services. It stops if an earlier installation is there: then follow the update steps [below](#test-and-maintain). It waits for the GPU warm-up and checks that the gateway answers 401 without a bearer. Both units allow connections only within the host. The transcription service may use 12 GiB of memory and three CPU cores, the gateway 256 MiB and one core. Then look for the GPU process with `nvidia-smi`. No automatic CPU swap occurs if CUDA is unavailable.
4. Use the existing authenticated Cloudflare Tunnel deployment. Back up the current configuration outside the repository. Add the following rule above the API hostname's catch-all, substituting the existing hostname. Keep all unrelated rules and the final catch-all.

```yaml
- hostname: <existing-api-hostname>
  path: ^/internal/tangwong/v1/(transcribe|summarize|stream)$
  service: http://127.0.0.1:8776
```

5. Validate `cloudflared tunnel ingress validate` and use `cloudflared tunnel ingress rule` for both allowed and denied paths. For availability start a temporary replica with the new configuration and a separate metrics port. Wait for four connections on its local `/ready`, drain active requests, switch the primary, recheck its four connections and stop the temporary replica. Confirm the existing routes still work and unauthenticated requests to the gateway return 401.
6. Set `ASR_GATEWAY_URL` to the HTTPS origin plus the prefix above. Transfer `/etc/tangwong-asr/gateway.token` directly to the private speech Worker's `ASR_GATEWAY_TOKEN` secret via stdin. Keep both that file and `/etc/tangwong-asr/summary.key` root-only (0600). Secrets and infrastructure identifiers stay out of the repository, client and logs.

## Test and maintain

Run from `apps/asr`. The CPU contract tests use local stand-ins with independent speaker sessions, malformed requests, negations, untrusted instructions and transcript attribution checks. The `check` job of [CI](../../.github/workflows/ci.yml) runs the same tests for every pull request and before every deploy. No workflow reaches the GPU host: a merge changes nothing there, and the steps below are done by hand.

```sh
uv run --no-project --python 3.12 --with-requirements gateway-requirements.txt python -m unittest -v
```

For an authorized synthetic Thai WAV on the VM, use a mono 16 kHz PCM16 sample lasting 2–10 s. The benchmark prints only timings and consistency. It measures loopback calls after upload, excluding microphone segmentation, network hops and UI rendering.

```sh
cd /srv/tangwong-asr
runuser -u tangwong-asr -- .venv/bin/python benchmark.py < /path/to/synthetic.wav
```

For a new format update the VM gateway first, then the private speech Worker. Run the [GPU and summary probe](../../docs/DEPLOY.en.md#thai-speech-on-a-gpu-and-pathumma-summaries) before deploying the application Worker. Earlier callers can continue using the excerpt and recap formats. To roll back, revert the application Worker first.

For updates back up the affected root-owned scripts and service units first. Copy `engine.py`, `server.py`, `benchmark.py` to `/srv/tangwong-asr`, and `gateway.py`, `summary.py`, `tasks.py`, `../../packages/meeting/vocabulary.json` to `/srv/tangwong-asr-gateway`. A changed unit goes to `/etc/systemd/system`, followed by `systemctl daemon-reload`. Check for zero active requests, restart only changed services and repeat health and synthetic checks. Roll back by restoring those scripts or disabling GPU routing in the private Worker and retaining the Paxa path. Restore the saved tunnel rules with the same replica procedure before retiring the gateway. Revoke the dedicated `tangwong-summary` virtual key when decommissioning the installation.

## Models

Powered by [Pruksa](https://huggingface.co/geniustree/pruksa) and [Pruksa-Stream](https://huggingface.co/geniustree/pruksa-stream) Thai ASR by Genius-Tree Co., Ltd. The [offline notice](https://huggingface.co/geniustree/pruksa/blob/main/NOTICE) and [streaming notice](https://huggingface.co/geniustree/pruksa-stream/blob/main/NOTICE) describe the upstream NECTEC models and the [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) terms for Genius-Tree contributions. The streaming base is licensed by NVIDIA Corporation under the [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/). We use the unmodified checkpoints and keep their notices on the host.
