"""Compare local /transcribe services on identical approved WAVs. Print aggregates only."""

import argparse
import http.client
import json
import subprocess
import tempfile
import time
import wave
from pathlib import Path

from evaluate import check, evaluate

SYNTHETIC = Path(__file__).parent / "benchmarks" / "synthetic.json"


def generate(directory, clips):
    # Only the versioned synthetic script is spoken. Never send private references to say.
    aiff = directory / "temp.aiff"
    for i, clip in enumerate(clips, 1):
        subprocess.run(["say", "-v", "Kanya", "-r", "170", "-o", aiff, clip["text"]], check=True)
        subprocess.run(
            ["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", aiff, directory / f"{i}.wav"],
            check=True,
        )
        aiff.unlink()


def read_clip(path):
    with wave.open(str(path)) as wav:
        check((wav.getnchannels(), wav.getframerate(), wav.getsampwidth()) == (1, 16000, 2))
        frames = wav.getnframes()
        check(1600 <= frames <= 160000)
        pcm = wav.readframes(frames)
        check(len(pcm) == 2 * frames)
        return pcm


def transcribe(port, pcm):
    # No redirects, environment proxies, uploaded file names or transcript logging.
    start = time.perf_counter()
    client = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        client.request("POST", "/transcribe", pcm, {"content-type": "application/octet-stream"})
        response = client.getresponse()
        check(response.status == 200)
        text = json.loads(response.read(65536))["text"]
    finally:
        client.close()
    return {"text": text, "ms": (time.perf_counter() - start) * 1000}


def compare(directory, clips, ports):
    check(clips and all(0 < p < 65536 for p in ports))
    first = read_clip(directory / "1.wav")
    for port in ports:
        transcribe(port, first)
    runs = [{"asr": []} for _ in ports]
    seconds = 0
    for i in range(1, len(clips) + 1):
        audio = read_clip(directory / f"{i}.wav")
        seconds += len(audio) / 32000
        for port, run in zip(ports, runs, strict=True):
            run["asr"].append(transcribe(port, audio))
    return {"audio_seconds": round(seconds, 3), "results": evaluate({"clips": clips, "runs": runs})}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--synthetic", action="store_true", help="Generate the public Thai test set on macOS")
    source.add_argument(
        "--wav-dir", type=Path, help="Approved directory with reference.json and 1.wav, 2.wav, ..."
    )
    parser.add_argument(
        "--port", type=int, action="append", required=True, help="Local port, repeat for comparison"
    )
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp) if args.synthetic else args.wav_dir
        reference = SYNTHETIC if args.synthetic else directory / "reference.json"
        clips = json.loads(reference.read_text(encoding="utf-8"))["clips"]
        if args.synthetic:
            generate(directory, clips)
        print(json.dumps(compare(directory, clips, args.port), indent=2))


if __name__ == "__main__":
    try:
        main()
    except (
        OSError,
        ValueError,
        EOFError,
        KeyError,
        AttributeError,
        TypeError,
        OverflowError,
        RecursionError,
        wave.Error,
        http.client.HTTPException,
        subprocess.CalledProcessError,
    ):
        raise SystemExit("Evaluation failed. Check the fixture, WAV format and loopback services.") from None
