# notation-site

BPL / APL 学习笔记与论文精读站，纯静态 HTML，可直接由 GitHub Pages 托管。

## 主要页面

| 页面 | 说明 |
| --- | --- |
| `index.html` | 《Notation as a Tool of Thought》（K. E. Iverson, 1979 图灵奖演讲）英文原文 + 中文直译精读 |
| `why_bpl_irresistable.html` | 为什么 BPL 如此特别（Why BPL is irresistible） |
| `arithmetic_book.html` / `arithmetic.html` 及 `arithmetic_ch1_*.html` | 《Arithmetic》（Iverson 2002）章节精读 |
| `Summon_BPL_Operators.html` | BPL 运算符词典（中英对照、发音、示例） |
| `BPL_Study_Sessions.html` 及各分册 | BPL Study Sessions 学习会话合集 |
| `BPL_Drawing_And_Animation.html` | BPL 画图与动画示例 |
| `bpl_class.html` | BPL 课程页 |

## 本地预览

在本目录启动任意静态服务器即可，例如：

```bash
python3 -m http.server 8000
```

然后浏览器打开 http://localhost:8000/ 。

## 说明

- 页面里的 BPL 运行时与 APL 字体从 jsdelivr CDN 加载，仓库内不打包本地 wasm 引擎。
- APL/BPL 记号与示例源自 K. E. Iverson 的著作与讲座；`basedpl` 由 AnswerDotAI 提供。
