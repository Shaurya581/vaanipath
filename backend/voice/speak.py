"""Local neural voice for demo mode (Indic-Mio by SPRING Lab, IIT Madras).

Reads one JSON request per line on stdin and writes one JSON reply per line on stdout.
`speak.py --download FOLDER` fetches the models once. After that nothing here uses the network.
"""
import base64
import json
import os
import sys
from pathlib import Path

LM = ("SPRINGLab/Indic-Mio", "25feace00ca76c71c40b1e8d921fd3c2943c545e", "indic-mio")
CODEC = ("Aratako/MioCodec-25Hz-24kHz", "3a737f0de2c6324cb2fe40c1fbd1056c7add423d", "miocodec")
FIRST_AUDIO_TOKEN, AUDIO_TOKENS, END = 151669, 12800, 151645
VOICES = {"en": "bright", "hi": "deep", "hinglish": "deep", "ta": "calm"}


def download(folder):
    from huggingface_hub import snapshot_download

    for repo, revision, name in (LM, CODEC):
        snapshot_download(repo, revision=revision, local_dir=folder / name, ignore_patterns=["samples/*"])
    load(folder)  # Also fetches the small feature model the decoder is built with.
    (folder / "ready").write_text("ok\n")


def load(folder):
    os.environ["TORCH_HOME"] = str(folder / "torch")
    import torch
    from miocodec import MioCodecModel
    from transformers import AutoModelForCausalLM, AutoTokenizer, logging

    logging.set_verbosity_error()
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    lm, codec = folder / LM[2], folder / CODEC[2]
    tokenizer = AutoTokenizer.from_pretrained(lm, local_files_only=True, padding_side="left")
    model = AutoModelForCausalLM.from_pretrained(
        lm, local_files_only=True, dtype=torch.float16 if device == "mps" else torch.float32
    )
    decoder = MioCodecModel.from_pretrained(
        config_path=str(codec / "config.yaml"), weights_path=str(codec / "model.safetensors")
    )
    # These parts only analyse recordings. Speaking never uses them, so do not keep them in memory.
    del decoder.ssl_feature_extractor.model.encoder, decoder.local_encoder, decoder.global_encoder
    return tokenizer, model.to(device).eval(), decoder.to(device).eval()


def make_speaker(folder):
    import numpy as np
    import torch

    tokenizer, model, decoder = load(folder)
    presets = json.loads((Path(__file__).parent / "voices.json").read_text())

    def codes_for(sentences, seed):
        torch.manual_seed(seed)
        prompts = [
            tokenizer.apply_chat_template(
                [{"role": "user", "content": text}], tokenize=False, add_generation_prompt=True
            )
            for text in sentences
        ]
        batch = tokenizer(prompts, return_tensors="pt", padding=True).to(model.device)
        limit = min(700, 40 + 4 * max(map(len, sentences)))
        made = model.generate(**batch, max_new_tokens=limit, do_sample=True, temperature=0.8, top_p=0.95)
        rows = []
        for row in made[:, batch.input_ids.shape[1] :].tolist():
            codes = [t - FIRST_AUDIO_TOKEN for t in row if 0 <= t - FIRST_AUDIO_TOKEN < AUDIO_TOKENS]
            # Without an end mark the sentence was cut off or is rambling, so it cannot be used.
            rows.append(codes if END in row and len(codes) > 5 else None)
        return rows

    def to_pcm(codes, voice):
        wave = decoder.decode(
            global_embedding=voice, content_token_indices=torch.tensor(codes, device=model.device)
        )
        wave = wave.float().cpu().numpy()
        loud = np.flatnonzero(np.abs(wave) > 0.01)
        if not len(loud) or not np.isfinite(wave).all():
            raise ValueError("silent audio")
        edge = int(0.04 * decoder.config.sample_rate)
        wave = wave[max(0, loud[0] - edge) : loud[-1] + edge]
        return (wave / np.abs(wave).max() * 0.85 * 32767).astype("<i2").tobytes()

    @torch.inference_mode()
    def speak(sentences, language):
        voice = torch.tensor(presets[VOICES[language]], device=model.device)
        rows = codes_for(sentences, 0)
        for seed in (1, 2):
            missing = [i for i, codes in enumerate(rows) if codes is None]
            if missing:
                for i, codes in zip(missing, codes_for([sentences[i] for i in missing], seed)):
                    rows[i] = codes
        if None in rows:
            raise ValueError("incomplete speech")
        audio = [to_pcm(codes, voice) for codes in rows]
        if model.device.type == "mps":
            torch.mps.empty_cache()
        return audio

    return speak


def serve(folder):
    os.environ["HF_HUB_OFFLINE"] = "1"
    replies = os.fdopen(os.dup(1), "w", buffering=1)
    os.dup2(2, 1)  # Keep library messages out of the replies.
    speak = make_speaker(folder)
    for line in sys.stdin:
        request = json.loads(line)
        try:
            audio = speak(request["sentences"], request["language"])
            reply = {"audio": [base64.b64encode(pcm).decode() for pcm in audio]}
        except Exception as error:  # One bad sentence must not stop the voice.
            reply = {"error": type(error).__name__}
        replies.write(json.dumps({"id": request["id"], **reply}) + "\n")


if __name__ == "__main__":
    target = Path(sys.argv[-1]).resolve()
    download(target) if "--download" in sys.argv else serve(target)
