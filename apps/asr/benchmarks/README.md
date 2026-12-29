# Comparing Thai transcription and per-speaker recaps

[ภาษาไทย](README.th.md)

Use the same audio and reviewed facts for every candidate. Test summaries first on corrected text, then on each recognizer’s output. This separates missing details in transcription from errors in the recap. Run commands in `apps/asr` with Python 3.12 or later. The tools use only the standard library and print aggregate metrics in input order.

## Synthetic comparison on 2026-12-29

The [test script](synthetic.json) has 12 clips, 5 speaker labels and 12 expected facts. We used one Thai Kanya voice at 170 words/min on macOS, totaling 46.326 seconds. The speaker labels test assignment to known microphones. They do not measure the ability to distinguish voices.

| Recognizer                       | Character errors | Technical terms recovered | Median ms | p95 ms |
| -------------------------------- | ---------------- | ------------------------- | --------- | ------ |
| Pruksa v3 Offline, CUDA on VM    | 34/426 (7.98%)   | 10/16                     | 147.87    | 174.61 |
| Paxa PoopeyASR 0.2.0, CPU on Mac | 28/426 (6.57%)   | 9/16                      | 246.86    | 302.73 |

Both recognizers missed the exact spelling of API, log, Slack and dashboard. Thai speech synthesis of English terms can itself introduce errors. Timings include one loopback HTTP request per clip after one warm-up, excluding network transport to the VM. Hardware differs. Repeat with real, authorized meeting samples before selecting a recognizer.

| Input and recap model                                 | Facts matched | Owner correct / assessed | Recap time |
| ----------------------------------------------------- | ------------- | ------------------------ | ---------- |
| Corrected text → Pathumma 4.1 35B                     | 10/12         | 12/12                    | 3.275 s    |
| Corrected text → Qwen2.5 3B Instruct 4-bit, local MLX | 3/12          | 7/10                     | 8.026 s    |
| Corrected text → Pathumma with verification           | 10/12         | 12/12                    | 3.962 s    |
| Pruksa → Pathumma with verification                   | 8/12          | 9/9                      | 4.839 s    |
| Paxa → Pathumma with verification                     | 7/12          | 9/9                      | 5.037 s    |

Each row measures one run using the same final drafting prompt before application Worker filtering. Timing excludes ASR. The initial Qwen trial with an earlier prompt and no JSON mode returned invalid JSON. The later valid trial mixed topics across speakers on three points. Pathumma linked a PDF to a sales report without supporting evidence even after verification. It also classified an unfinished search task as work in progress. This small set helped tune the prompt and vocabulary, so use fresh data for a release decision.

Replaying these verified Pathumma responses through the application Worker matched 12/12 facts for corrected text, 8/12 for Pruksa and 9/12 for Paxa. The filter removed the unrelated heading from the PDF task and reclassified the unfinished search task. This is a regression check on the same examples used to tune the filter. Accuracy on other meetings remains unknown.

## Run the comparison

```sh
python3 -m unittest -v test_evaluate
python3 evaluate_wav.py --synthetic --port 8775 --port 8080
python3 evaluate_wav.py --wav-dir "$APPROVED_DIR" --port 8775
python3 evaluate.py < "$APPROVED_DIR/comparison.json"
```

- [evaluate_wav.py](../evaluate_wav.py) expects an already running `127.0.0.1` service per port with the [PCM contract](../README.md). Supply only ports for approved local inference. It never follows redirects. On macOS `--synthetic` creates temporary WAVs using `say` and `afconvert`. For authorized recordings, keep `reference.json` with a `clips` array and numbered `1.wav`, `2.wav`, … files together outside the repository. Each clip must be mono PCM16LE at 16 kHz, 0.1–10 s.
- [evaluate.py](../evaluate.py) is entirely offline. Start with `clips` and `facts` as in [synthetic.json](synthetic.json). Add a `runs` array with each candidate’s results. Each run may have `asr` (one `{"text":"…","ms":123}` per clip), `recap` (the [gateway](../README.md) point array) plus total `ms`, or both. Use one-based clip numbers. Legacy points with a single `clip` also work. Keep model names in your own ordered notes.
- Use only recordings and transcripts approved for evaluation. Remove identifying details, use numbered speakers and disable content logging on the local services. Have reviewers correct the transcript and annotate each fact before comparing models. Include interruptions, shared microphones, questions, explicit negations and corrections. Keep all private fixtures and predictions outside version control and remove working copies according to their retention rules.

## Read the scores

- CER is the sum of per-clip character edit distances divided by the total reference code points. Case folding and NFC normalization retain letters, numbers and marks including Thai vowels and tones. Spaces and punctuation are ignored. Term recall checks each distinct annotated `terms` string per clip as a normalized substring. Undefined ratios are `null`.
- A fact matches once when all its distinct `requires` phrases occur, the cited owner and `kind` agree, and checks pass. Optional `supports` lists allowed source IDs. Optional `forbid` lists contradictory phrases. Use distinctive terms so facts can be separated. The report includes recall by kind and overall.
- Ownership is assessed only on points with valid single-speaker references and matching phrases. A heading from a different speaker counts as mixed ownership. Read the assessed count alongside recall.
- The `review` counters flag one issue per rejected point, including unsupported citations, new Latin identifiers or numbers, contradictions, duplicates, ambiguous or unmatched content and mismatched owners or labels. Check flagged items and a sample of accepted items manually. A sound paraphrase can miss an exact term, and a fabricated explanation may use only words already present.
