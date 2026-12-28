"""Pruksa on CUDA. HTTP requests carry completed clips, streams own their decoder state."""

import copy
from pathlib import Path

import numpy as np
import torch
from nemo.collections.asr.models import ASRModel
from nemo.collections.asr.parts.utils.streaming_utils import CacheAwareStreamingAudioBuffer
from nemo.utils import logging
from omegaconf import open_dict

MODELS = Path(__file__).resolve().parent / "models"
CHUNK = 8960  # 560 ms at 16 kHz


def samples(data):
    return np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768.0


def load_model(name, live):
    model = ASRModel.restore_from(str(MODELS / name), map_location="cpu").eval()
    cfg = copy.deepcopy(model.cfg.decoding)
    with open_dict(cfg):
        if live:
            # Cache-aware previews. The final text comes from the offline beam search.
            cfg.strategy = "greedy_batch"
            cfg.greedy.use_cuda_graph_decoder = False
        else:
            cfg.strategy = "malsd_batch"
            cfg.beam.beam_size = 6
            cfg.beam.return_best_hypothesis = True
            cfg.beam.allow_cuda_graphs = False
    model.change_decoding_strategy(cfg)
    if live:
        model.encoder.set_default_att_context_size([70, 6])
        model.encoder.setup_streaming_params()
    return model.cuda()


class Engine:
    def __init__(self, live=True):
        logging.set_verbosity(logging.ERROR)
        if not torch.cuda.is_available():
            raise RuntimeError("CUDA not ready")
        # Clamp the PyTorch allocator on the shared accelerator. Never silently use CPU.
        torch.cuda.set_per_process_memory_fraction(0.21)
        torch.set_num_threads(2)
        self.offline = load_model("pruksa_v3_offline.nemo", False)
        self.live = load_model("pruksa_v3_stream_560ms.nemo", True) if live else None
        self.transcribe([bytes(32000)])
        if self.live is not None:
            self.buffer = CacheAwareStreamingAudioBuffer(
                model=self.live, online_normalization=self.live.cfg.preprocessor.normalize != "NA"
            )
            self.preview(None, bytes(2 * CHUNK))

    @torch.inference_mode()
    def transcribe(self, clips):
        batch = [samples(clip) for clip in clips]
        results = self.offline.transcribe(
            batch, batch_size=len(batch), num_workers=0, verbose=False, return_hypotheses=True
        )
        if len(results) != len(batch):
            raise RuntimeError("Unexpected result count")
        texts = []
        for waveform, item in zip(batch, results, strict=True):
            # RNNT may hallucinate a short word on silence, even within a voiced batch.
            if np.ptp(waveform) < 0.001:
                texts.append("")
                continue
            if isinstance(item, list):
                item = item[0]
            text = item if isinstance(item, str) else item.text
            if not isinstance(text, str):
                raise TypeError("Unexpected result type")
            texts.append(text.strip())
        return texts

    @torch.inference_mode()
    def preview(self, state, chunk):
        if state is None:
            # Share the immutable preprocessor, never another speaker's cache or audio.
            buffer = copy.copy(self.buffer)
            buffer.reset_buffer()
            cache = self.live.encoder.get_initial_cache_state(batch_size=1)
            predicted = hypotheses = None
        else:
            buffer, cache, predicted, hypotheses = state
        buffer.append_audio(samples(chunk), stream_id=-1 if buffer.step == 0 else 0)
        # Never consume a short chunk as if it were the last one. Offline decoding
        # on 'end' includes any short tail, using only that socket's audio.
        while True:
            sizes = buffer.streaming_cfg.chunk_size
            needed = sizes[int(buffer.step > 0)] if isinstance(sizes, list) else sizes
            if buffer.buffer.size(-1) - buffer.buffer_idx < needed:
                break
            features, lengths = next(iter(buffer))
            previous = buffer.streaming_cfg.drop_extra_pre_encoded if buffer.step > 1 else 0
            predicted, _, c1, c2, c3, hypotheses = self.live.conformer_stream_step(
                processed_signal=features,
                processed_signal_length=lengths,
                cache_last_channel=cache[0],
                cache_last_time=cache[1],
                cache_last_channel_len=cache[2],
                previous_hypotheses=hypotheses,
                previous_pred_out=predicted,
                drop_extra_pre_encoded=previous,
                keep_all_outputs=False,
                return_transcription=True,
            )
            cache = (c1, c2, c3)
        text = hypotheses[0].text.strip() if hypotheses else ""
        return (buffer, cache, predicted, hypotheses), text
