# 《三国密议》八将立绘美术归档与补全指南

本目录保留全部八名武将的写实国风原画与生成提示词，画风统一沿用 `art/lubu/prompt.md`（写实国风手绘厚涂 + 宣纸肌理 + 左侧胸像主体 + 右侧渐隐墨雾）。

## 当前资源状态

| 武将 | ID | 主题色 | 当前线上/网页资产 | 原画状态 |
|---|---|---|---|---|
| 吕布 | `lv` | `#b67d82` | `public/lubu.webp` | 已完成 `art/lubu/lubu.png` |
| 关羽 | `guan` | `#85a391` | `public/heroes/guan.webp` | 已完成 `art/guan/guan.png` |
| 曹操 | `cao` | `#bf7856` | `public/heroes/cao.webp` | 已完成 `art/cao/cao.png` |
| 刘备 | `liu` | `#78a889` | `public/heroes/liu.webp` | 已完成 `art/liu/liu.png` |
| 诸葛亮 | `zhuge` | `#8ca4ce` | `public/heroes/zhuge.webp` | 已完成 `art/zhuge/zhuge.png` |
| 司马懿 | `sima` | `#a899bc` | `public/heroes/sima.webp` | 已完成 `art/sima/sima.png` |
| 张飞 | `zhang` | `#bd9a67` | `public/heroes/zhang.webp` | 已完成 `art/zhang/zhang.png` |
| 貂蝉 | `diao` | `#c093ad` | `public/heroes/diao.webp` | 已完成 `art/diao/diao.png` |

## 资源更新流程

1. 全部八将原画已归档，五将补充记录见[实际生成提示词和原画](prompts-five.md)，网页端与离线单文件已全部切换为轻量 WebP 立绘。
2. 若后续重绘任意武将，替换 `art/<id>/<id>.png` 后运行 `python scripts/build-art.py` 即可重新压制 `public/heroes/<id>.webp` 与 `online/public/heroes/<id>.webp`。
3. 运行 `npm run solo` 与 `npm run verify` 更新离线入口并核验三端一致。

## 五将写实立绘提示词模板（与 `lubu.png` 同风格）

- **刘备 (`liu`)**：Noble benevolent yet resolute Han Chinese lord in his late thirties, warm compassionate eyes, neatly trimmed dark beard, jade-and-antique-gold scholar-lord hair crown, deep pine-green Shu brocade robes with subtle bronze-gold shoulder plates, soft warm-jade rim light, misty pine ink wash fading to near-black on the right.
- **诸葛亮 (`zhuge`)**：Refined serene Han Chinese strategist in his early thirties, penetrating calm eyes, ivory-silk and dark-jade scholar's cap (纶巾道冠), dark indigo crane-cloud Daoist cloak (鹤氅), cool pale moonlight rim light, nocturnal ink wash clouds and faint starlight motes fading to near-black on the right.
- **司马懿 (`sima`)**：Calculating enigmatic Han Chinese grand strategist in his mid-forties, lean sculpted face, hawk-like narrowed watchful eyes, dark hair with silver temples, tall dark-iron and antique-silver crown, dark obsidian-purple court robes, cold violet-silver rim light, brooding ink fog fading to near-black on the right.
- **张飞 (`zhang`)**：Fierce fearless Han Chinese vanguard general in his mid-thirties, broad frame, bold furrowed brows, wide blazing eyes, bristling dark beard, hammered bronze headband crown, heavy blackened-iron tiger-relief shoulder armor, fiery amber rim light, vigorous dry-brush ink splashes fading to near-black on the right.
- **貂蝉 (`diao`)**：Breathtaking poised deeply intelligent Han Chinese noblewoman in her early twenties, subtle veiled determination in expressive eyes, classical Han updo with antique-gold filigree hairpins, layered dusty rose-plum and charcoal silk Han robes, cool silvery moonlight rim light, ethereal ink wash mist fading to near-black on the right.
