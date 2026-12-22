#!/usr/bin/env python3
"""使用微软神经网络语音（edge-tts）为《三国密议》八名武将生成分角色技能台词 MP3，并同步至 online/。"""
import asyncio
import os
import shutil
import edge_tts

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIRS = [
    os.path.join(ROOT, 'public', 'audio', 'voices'),
    os.path.join(ROOT, 'online', 'public', 'audio', 'voices'),
]

# 按八将性格量身匹配不同声线、语速与音调（共 9 条）
VOICE_LINES = [
    # 吕布 · 搦战：豪迈霸气青年战将
    ('lv', 'zh-CN-YunjianNeural', '+6%', '+2Hz', '今日帐前，你我二人，必去其一！'),
    # 曹操 · 挟令：威严沉稳乱世雄主
    ('cao', 'zh-CN-YunyangNeural', '-4%', '-6Hz', '奉天子以令不臣，此票重逾千钧！'),
    # 貂蝉 · 离间命中：清丽从容暗藏锋芒
    ('diao_hit', 'zh-CN-XiaoxiaoNeural', '-4%', '-2Hz', '一言动千钧，双票化虚无。'),
    # 貂蝉 · 离间落空：轻柔克制
    ('diao_miss', 'zh-CN-XiaoyiNeural', '-6%', '-2Hz', '月下轻试，惜未成隙。'),
    # 刘备 · 共患难：苍凉仁厚、掷地有声
    ('liu', 'zh-CN-YunxiNeural', '-8%', '-8Hz', '既同席谋国，安忍独生！'),
    # 诸葛亮 · 观星：儒雅沉静、洞悉天机
    ('zhuge', 'zh-CN-YunxiNeural', '-10%', '-2Hz', '夜观天象，忠奸自明。'),
    # 司马懿 · 鹰视：低沉阴鸷、深不可测
    ('sima', 'zh-CN-YunyangNeural', '-12%', '-14Hz', '暗夜动静，尽收眼底。'),
    # 关羽 · 守义：刚正雄浑、义薄云天
    ('guan', 'zh-CN-YunjianNeural', '-6%', '-10Hz', '义之所在，吾往守之！'),
    # 张飞 · 断喝：怒吼刚烈、气势吞虎
    ('zhang', 'zh-CN-YunjianNeural', '+12%', '-8Hz', '燕人张飞在此，何人敢动！'),
]


async def synth_one(key: str, voice: str, rate: str, pitch: str, text: str, proxy: str | None):
    primary_out = os.path.join(OUT_DIRS[0], f'{key}.mp3')
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch, proxy=proxy)
    await comm.save(primary_out)
    for extra in OUT_DIRS[1:]:
        shutil.copy2(primary_out, os.path.join(extra, f'{key}.mp3'))
    return key, os.path.getsize(primary_out)


async def main():
    for d in OUT_DIRS:
        os.makedirs(d, exist_ok=True)
    proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('HTTP_PROXY') or None
    results = []
    for item in VOICE_LINES:
        res = await synth_one(*item, proxy=proxy)
        results.append(res)
        print(f'OK {res[0]}.mp3 ({res[1]:,} bytes)')
    total = sum(size for _, size in results)
    print(f'Total: {len(results)} files, {total:,} bytes')


if __name__ == '__main__':
    asyncio.run(main())
