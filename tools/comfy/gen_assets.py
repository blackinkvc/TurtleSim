"""调用本地 ComfyUI API 生成单张图并归档到 manifest。

只使用标准库，适合后台静默运行：
    python tools/comfy/gen_assets.py --workflow wf.json --prompt "..." --seed 1 --out out.png

约定：
- workflow 必须是 ComfyUI 的 API 格式 JSON；
- 字符串中可用 {{PROMPT}} / {{NEGATIVE}} / {{SEED}} 占位符；
- 结果记录写入 assets/manifest.csv。
"""

import argparse
import csv
import json
import os
import time
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone

DEFAULT_SERVER = "http://127.0.0.1:8188"


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--workflow", required=True)
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--negative", default="low quality, watermark, text")
    parser.add_argument("--seed", type=int, default=20261126)
    parser.add_argument("--out", required=True)
    parser.add_argument("--server", default=DEFAULT_SERVER)
    parser.add_argument("--manifest", default="assets/manifest.csv")
    parser.add_argument("--timeout", type=int, default=300)
    return parser.parse_args(args=None)


def replace_placeholders(node, prompt, negative, seed):
    if isinstance(node, dict):
        return {key: replace_placeholders(value, prompt, negative, seed) for key, value in node.items()}
    if isinstance(node, list):
        return [replace_placeholders(value, prompt, negative, seed) for value in node]
    if isinstance(node, str):
        return (
            node.replace("{{PROMPT}}", prompt)
            .replace("{{NEGATIVE}}", negative)
            .replace("{{SEED}}", str(seed))
        )
    return node


def post_json(url, payload):
    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url, data=data, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request) as response:
        return json.loads(response.read().decode("utf-8"))


def get_json(url):
    with urllib.request.urlopen(url) as response:
        return json.loads(response.read().decode("utf-8"))


def wait_for_result(server, prompt_id, timeout):
    deadline = time.time() + timeout
    while time.time() < deadline:
        history = get_json(f"{server}/history/{prompt_id}")
        if prompt_id in history:
            return history[prompt_id]
        time.sleep(2)
    raise TimeoutError(f"等待 ComfyUI 结果超时：{prompt_id}")


def download_image(server, image_info, destination):
    query = urllib.parse.urlencode(
        {
            "filename": image_info["filename"],
            "subfolder": image_info.get("subfolder", ""),
            "type": image_info.get("type", "output"),
        }
    )
    url = f"{server}/view?{query}"
    os.makedirs(os.path.dirname(destination) or ".", exist_ok=True)
    with urllib.request.urlopen(url) as response, open(destination, "wb") as handle:
        handle.write(response.read())


def append_manifest(path, row):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    is_new = not os.path.exists(path)
    with open(path, "a", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=[
                "path",
                "kind",
                "source",
                "created_at",
                "prompt",
                "seed",
                "workflow_version",
                "model_hash",
            ],
        )
        if is_new:
            writer.writeheader()
        writer.writerow(row)


def main():
    args = parse_args()

    if not os.path.exists(args.workflow):
        raise SystemExit(f"找不到工作流文件：{args.workflow}")

    with open(args.workflow, "r", encoding="utf-8") as handle:
        workflow = json.load(handle)
    workflow = replace_placeholders(workflow, args.prompt, args.negative, args.seed)

    client_id = str(uuid.uuid4())
    submitted = post_json(
        f"{args.server}/prompt", {"prompt": workflow, "client_id": client_id}
    )
    prompt_id = submitted.get("prompt_id")
    if not prompt_id:
        raise SystemExit(f"提交失败：{submitted}")

    result = wait_for_result(args.server, prompt_id, args.timeout)

    images = []
    for node_output in result.get("outputs", {}).values():
        images.extend(node_output.get("images", []))
    if not images:
        raise SystemExit("工作流没有输出图片")

    first = images[0]
    download_image(args.server, first, args.out)

    append_manifest(
        args.manifest,
        {
            "path": args.out,
            "kind": "generated-image",
            "source": f"comfyui:{args.server}",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "prompt": args.prompt,
            "seed": args.seed,
            "workflow_version": os.path.basename(args.workflow),
            "model_hash": "unrecorded",
        },
    )
    print(f"[gen_assets] wrote {args.out}")


if __name__ == "__main__":
    main()
