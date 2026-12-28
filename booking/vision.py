"""Offline MLX worker. No generated code or free-form model output leaves it."""
import json, os, sys, time
from contextlib import redirect_stdout
from holo_protocol import prepare, decode
os.environ['HF_HUB_OFFLINE']='1'
with redirect_stdout(sys.stderr):
    import mlx.core as mx
    from mlx_vlm import load, generate
    from mlx_vlm.prompt_utils import apply_chat_template
    model, processor = load(sys.argv[1], trust_remote_code=False)
new = sys.argv[2] == '4b'
for line in sys.stdin:
    req = json.loads(line)
    source, instruction, limit, spec = prepare(req['image'],req['task'],req.get('navigate'),new)
    start = time.monotonic()
    with redirect_stdout(sys.stderr):
        prompt = apply_chat_template(processor, model.config, instruction, num_images=1,enable_thinking=False)
        out = generate(model,processor,prompt,image=[source],max_tokens=limit,temperature=0,verbose=False)
    result = decode(out.text, *spec)
    result.update(ms=round((time.monotonic()-start)*1000),peakMB=round(mx.get_peak_memory()/1e6),
                  inputTokens=getattr(out,'prompt_tokens',None),outputTokens=getattr(out,'generation_tokens',None))
    print(json.dumps(result),flush=True)
