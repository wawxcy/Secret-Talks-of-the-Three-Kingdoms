#!/usr/bin/env python3
"""将 art/<id>/<id>.png 原画缩放并压制为 public/heroes/<id>.webp 与 online/public/heroes/<id>.webp。"""
import os
import subprocess
import tempfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERO_IDS = ['cao', 'liu', 'zhuge', 'sima', 'guan', 'zhang', 'diao']


def main():
    converted = []
    for hid in HERO_IDS:
        src = os.path.join(ROOT, 'art', hid, f'{hid}.png')
        if not os.path.exists(src):
            continue
        img = Image.open(src).convert('RGB').resize((768, 768), Image.Resampling.LANCZOS)
        with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tmp:
            tmp_path = tmp.name
        try:
            img.save(tmp_path, 'PNG')
            for sub in ('public', os.path.join('online', 'public')):
                out_dir = os.path.join(ROOT, sub, 'heroes')
                os.makedirs(out_dir, exist_ok=True)
                out_path = os.path.join(out_dir, f'{hid}.webp')
                subprocess.run(['cwebp', '-quiet', '-q', '82', '-m', '6', tmp_path, '-o', out_path], check=True)
            converted.append((hid, os.path.getsize(os.path.join(ROOT, 'public', 'heroes', f'{hid}.webp'))))
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
    for hid, size in converted:
        print(f'OK {hid}.webp ({size:,} bytes)')


if __name__ == '__main__':
    main()
