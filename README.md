# TSP Lab · 旅行商问题智能优化实验

**[在线体验 →](https://hulot0715.github.io/TSP-Lab/)**　直接在浏览器中切换地图、勾选算法，查看路线和收敛曲线。

同一张地图，四种搜索方法。项目把模拟退火（SA）、遗传算法（GA）、蚁群算法（ACO）和离散粒子群（PSO）放在同一套 Python 实验中，比较路线长度、稳定性、搜索开销和局部优化的收益。

**[选择实验](#选择实验)** · [阅读实验报告](REPORT.md) · [下载交互报告](https://github.com/Hulot0715/TSP-Lab/raw/refs/heads/main/results/index.html) · [逐次数据](results/runs.csv) · [参数对照](results/sweeps.csv)

![四种算法在地图 24341 上各自找到的最佳路线](results/routes.svg)

上图展示城市种子 24341 上每种算法在 10 次运行中找到的最短路线。表格以平均值为主，包含每次 20,000 次候选评估的全部结果。距离越小越好。

| 方法 | 平均距离 | 样本标准差 | 最佳距离 | 平均耗时（ms） | 追加 2-opt 后均值 |
| --- | ---: | ---: | ---: | ---: | ---: |
| ACO 蚁群 | 5443.74 | 12.63 | 5439.75 | 391.58 | 5439.57 |
| SA 模拟退火 | 5714.06 | 213.10 | 5477.35 | 34.25 | 5714.06 |
| GA 遗传 | 6078.38 | 215.47 | 5685.42 | 152.96 | 5802.26 |
| PSO 离散粒子群 | 6417.74 | 390.54 | 6045.77 | 224.15 | 5843.84 |

在本次测试的三张地图中，ACO 的原始平均距离均最短，SA 的平均搜索时间均最低。简单的最近邻加 2-opt 在其中两张地图上也很有竞争力。[完整结果与适用范围](REPORT.md)

## 快速开始

**查看已有结果**　[打开在线交互报告](https://hulot0715.github.io/TSP-Lab/)，无需下载或安装 Python。勾选想研究的算法，统计表、路线选择、收敛曲线和参数对照会一起更新。切换城市种子可查看其他地图。筛选只影响当前视图，原始数据保持不变。

重新运行需要 Python 3.10+ 和 NumPy。建议使用独立虚拟环境。在项目根目录执行以下命令。

```bash
python -m pip install -r requirements.txt
python -m tsp_lab --budget 2000 --repeats 2
```

运行后打开 `runs/latest/index.html`。默认输出与仓库中保存的正式实验分开。重复使用同一路径会覆盖该目录下同名输出文件。

## 选择实验

在 `--algorithms` 后写一个或多个算法代号，用空格分隔。支持任意不重复的组合，省略该选项会运行全部四种算法。

| 实验 | 代号 | 方法 | 加上 `--sweep` 后对照的参数 |
| --- | --- | --- | --- |
| 一 | `SA` | 模拟退火 | 降温系数 |
| 二 | `GA` | 遗传算法 | 选择策略、种群规模、交叉概率 |
| 三 | `ACO` | 蚁群算法 | 信息素挥发率、距离权重 |
| 四 | `PSO` | 离散粒子群 | 惯性保留率 |

以下三个示例都使用 50 座城市、地图种子 24341、搜索种子 42 至 46，每次评估 20,000 条候选路线。每条命令独立运行，结果保存在各自的 `--out` 目录。打开其中的 `index.html` 查看图表，使用 `summary.csv` 比较均值和标准差。

### 单项实验 · 研究蚁群算法

观察挥发率和距离权重如何影响路线长度。换成 `SA`、`GA` 或 `PSO` 即可研究其他单项实验，建议同步修改输出目录。

```bash
python -m tsp_lab --algorithms ACO --repeats 5 --sweep --out runs/aco
```

### 两项对比 · 模拟退火与遗传算法

比较相同评估次数下的收敛速度、平均距离和运行时间。

```bash
python -m tsp_lab --algorithms SA GA --repeats 5 --out runs/sa-ga
```

### 三项对比 · 遗传算法、蚁群算法与离散粒子群

比较三种群体搜索方法，观察哪种方法在追加 2-opt 后改善最多。

```bash
python -m tsp_lab --algorithms GA ACO PSO --repeats 5 --out runs/ga-aco-pso
```

任意组合都可以加 `--sweep`。参数对照只在第一张地图上运行，每个取值最多使用前 5 个搜索种子。若想研究多张地图，可加 `--instances 24341 24342 24343`。

### 四项对比 · 复现正式实验

```bash
python -m tsp_lab --instances 24341 24342 24343 --cities 50 --budget 20000 --seed 42 --repeats 10 --sweep --out runs/full
```

正式运行环境为 Python 3.12.16、NumPy 2.3.5、Windows x64。精确复现时请使用相同版本。时间随设备与负载变化。每张地图单独生成，同一搜索种子可以在四种方法间配对比较。

## 验证和重新生成图表

```bash
python -m unittest discover -s tests -v
python -m tsp_lab.report runs/full
```

第二条命令从已有的 `results.json` 重建 HTML 和 SVG，无需重新运行算法。使用 `python -m tsp_lab --help` 查看全部参数。

**更新在线报告**　如果修改了报告模板，可运行 `python -m tsp_lab.report results` 重新生成正式报告。将更新后的 `results/index.html` 提交到 `main` 后，[发布工作流](.github/workflows/pages.yml) 会自动更新 GitHub Pages。个人实验保存在 `runs/`，不会发布。

## 项目导航

| 文件 | 内容 |
| --- | --- |
| [problem.py](tsp_lab/problem.py) | 坐标、距离、最近邻、2-opt 与 1-树下界 |
| [solvers.py](tsp_lab/solvers.py) | 四种搜索算法、候选评估计数和收敛轨迹 |
| [experiment.py](tsp_lab/experiment.py) | 重复实验、单因素对照、统计和导出 |
| [report.py](tsp_lab/report.py) / [template.html](tsp_lab/template.html) | 离线报告与路线预览 |
| [tests](tests/test_lab.py) | 几何、算子、可复现性、精确小实例与已发布数据检查 |
| [results](results/) | 120 次主实验、21 行参数对照、路线及收敛数据 |
